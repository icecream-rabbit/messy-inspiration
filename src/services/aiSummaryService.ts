import {
  AiConnectionProfile,
  AiFeatureRouting,
  AiSummaryRecord,
  AiSummarySections,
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
import { EXTERNAL_PLATFORM_LABELS } from './archiveImporter';

export interface SummarySectionMeta {
  key: SummarySectionKey;
  title: string;
  englishLabel: string;
  description: string;
}

export const SUMMARY_SECTION_META: SummarySectionMeta[] = [
  {
    key: 'overall_concept',
    title: '整體概念',
    englishLabel: 'Overall Concept',
    description: '綜合已選來源的核心故事方向、基調與核心懸念。',
  },
  {
    key: 'main_themes',
    title: '主要主題與氛圍',
    englishLabel: 'Main Themes',
    description: '反覆出現的意象、情感張力與創作母題。',
  },
  {
    key: 'character_overview',
    title: '角色總覽',
    englishLabel: 'Character Overview',
    description: '各來源提及的角色特徵、行為線索與待補充空白。',
  },
  {
    key: 'character_relationships',
    title: '角色關係',
    englishLabel: 'Character Relationships',
    description: '角色之間的互動、羈絆、對立或尚未明朗的連結。',
  },
  {
    key: 'worldbuilding_overview',
    title: '世界觀總覽',
    englishLabel: 'Worldbuilding Overview',
    description: '地點、規則、社會氛圍與時代背景線索。',
  },
  {
    key: 'established_info',
    title: '已確立的資訊',
    englishLabel: 'Established Information',
    description: '來源中明確寫下且彼此一致的設定重點。',
  },
  {
    key: 'undecided_info',
    title: '尚未確定的資訊',
    englishLabel: 'Undecided Information',
    description: '來源中仍處於保留、草稿或資料不足的設定空白。',
  },
  {
    key: 'timeline',
    title: '時間軸與事件脈絡',
    englishLabel: 'Timeline',
    description: '目前能辨識的事件先後順序或時間線缺口。',
  },
  {
    key: 'potential_contradictions',
    title: '潛在矛盾點',
    englishLabel: 'Potential Contradictions',
    description: '不同筆記或對話之間可能互相衝突的設定細節。',
  },
  {
    key: 'open_questions',
    title: '開放問題',
    englishLabel: 'Open Questions',
    description: '後續值得深入追問或釐清的創作問題。',
  },
  {
    key: 'interesting_connections',
    title: '跨來源的有趣連結',
    englishLabel: 'Interesting Connections Between Sources',
    description: '散落於不同筆記、圖片備註或對話中意外呼應的線索。',
  },
];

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
  archiveRecords: ArchiveRecord[]
): SelectableSummarySource[] {
  const sources: SelectableSummarySource[] = [];

  // 1. Messy Space items (notes, long notes, urls, documents, image descriptions/OCR)
  for (const item of canvasItems) {
    if (item.type === 'note' || item.type === 'long_note' || item.type === 'url') {
      const bodyParts = [
        item.content?.trim(),
        item.url ? `參考網址：${item.url}` : '',
      ].filter(Boolean);
      const excerpt = bodyParts.join('\n') || '（目前尚無內文）';
      sources.push({
        sourceId: `canvas_${item.id}`,
        originalItemId: item.id,
        kind: 'canvas_note',
        title: item.title?.trim() || (item.type === 'url' ? '未命名網址靈感' : '未命名便條'),
        subtitle:
          item.type === 'long_note'
            ? '長篇筆記'
            : item.type === 'url'
              ? '網址靈感'
              : '文字便條',
        excerptText: excerpt,
        charCount: excerpt.length,
        isAuthorised: true,
      });
    } else if (item.type === 'document') {
      const docBody = [
        item.textPreview?.trim(),
        item.content && item.content !== '已保存於本機瀏覽器資料庫'
          ? item.content.trim()
          : '',
      ]
        .filter(Boolean)
        .join('\n');
      const excerpt =
        docBody || `檔案名稱：${item.fileName || item.title}（此文件未提供純文字預覽內容）`;
      sources.push({
        sourceId: `canvas_${item.id}`,
        originalItemId: item.id,
        kind: 'canvas_document',
        title: item.title?.trim() || item.fileName || '未命名文件',
        subtitle: item.fileName ? `文件 · ${item.fileName}` : '上傳文件',
        excerptText: excerpt,
        charCount: excerpt.length,
        isAuthorised: true,
      });
    } else if (item.type === 'image') {
      const imgText = item.content?.trim();
      const excerpt = imgText
        ? `圖片標題：${item.title || item.fileName || '未命名圖片'}\n圖片描述／辨識文字：\n${imgText}`
        : `圖片標題：${item.title || item.fileName || '未命名圖片'}（尚未填寫圖片說明或 OCR 文字）`;
      sources.push({
        sourceId: `canvas_${item.id}`,
        originalItemId: item.id,
        kind: 'canvas_image',
        title: item.title?.trim() || item.fileName || '未命名圖片',
        subtitle: imgText ? '圖片與描述文字' : '圖片（僅檔名／無描述）',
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
        const speaker = m.role === 'user' ? '創作者' : '創作夥伴';
        const attNote =
          m.attachments && m.attachments.length > 0
            ? ` [附件：${m.attachments.map((a) => a.name).join('、')}]`
            : '';
        return `${speaker}${attNote}：${m.content}`;
      })
      .join('\n\n');

    sources.push({
      sourceId: `chat_${thread.id}`,
      originalItemId: thread.id,
      kind: 'buddy_chat',
      title: thread.title,
      subtitle: `夥伴對話 · ${thread.messages.length} 則訊息${thread.isArchived ? ' · 已封存' : ''}`,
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

    const platformLabel =
      EXTERNAL_PLATFORM_LABELS[record.sourcePlatform ?? 'other'];

    if (authorisedMessages.length === 0) {
      // Physically keep excerptText empty so unauthorised content is NEVER sent to AI
      sources.push({
        sourceId: `archive_${record.id}`,
        originalItemId: record.id,
        kind: 'external_archive',
        title: record.editedTitle ?? record.title,
        subtitle: `${platformLabel} · 未授權`,
        excerptText: '',
        charCount: 0,
        authorisedMessageCount: 0,
        isAuthorised: false,
        lockReason: '尚未於「AI 對話紀錄庫」授權讀取，無法納入分析',
      });
      continue;
    }

    const transcriptParts: string[] = [];
    if (record.userNotes?.trim()) {
      transcriptParts.push(`個人備註：${record.userNotes.trim()}`);
    }
    transcriptParts.push(
      ...authorisedMessages.map((m) => {
        const speaker = m.speakerName ?? (m.role === 'user' ? '使用者' : '外部 AI');
        return `${speaker}：${m.content}`;
      })
    );
    const excerpt = transcriptParts.join('\n\n');

    sources.push({
      sourceId: `archive_${record.id}`,
      originalItemId: record.id,
      kind: 'external_archive',
      title: record.editedTitle ?? record.title,
      subtitle: `${platformLabel} · 已授權 ${authorisedMessages.length} 則訊息`,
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

function extractJsonObject(rawText: string): unknown {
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
    throw new Error('模型回傳內容不是有效的 JSON 結構。');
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

  for (const meta of SUMMARY_SECTION_META) {
    const arr = root[meta.key];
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
        id: `stmt_${meta.key}_${Date.now()}_${idx}_${Math.random()
          .toString(36)
          .slice(2, 5)}`,
        text,
        epistemicType,
        citations: validCitations,
      });
    });

    sections[meta.key] = cleaned;
  }

  return sections;
}

export async function generateGroundedAiSummary(params: {
  selectedSources: SelectableSummarySource[];
  connection: AiConnectionProfile;
  existingSummaries: AiSummaryRecord[];
  parentSummaryId?: string;
  customTitle?: string;
}): Promise<AiSummaryRecord> {
  const {
    selectedSources,
    connection,
    existingSummaries,
    parentSummaryId,
    customTitle,
  } = params;

  const authorisedSources = selectedSources.filter(
    (s) => s.isAuthorised && s.excerptText.trim().length > 0
  );

  if (authorisedSources.length === 0) {
    throw new Error('請至少選取一項具有可讀取內容的已授權來源。');
  }

  if (
    connection.status !== 'configured' ||
    connection.category === 'simulated' ||
    !connection.endpointUrl.trim()
  ) {
    throw new Error('所選 AI 連線尚未完成設定或已停用，請先至「設定 -> AI 連線設定」完成配置。');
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

  const systemPrompt = [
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

  const userPrompt = `以下為本次選取的 ${snapshots.length} 項來源資料，請進行忠於原文的結構化整理：\n\n${sourcePayloadText}`;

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
    throw new Error(
      `無法連線至設定的 AI 端點（${connection.displayName}），請確認本機服務是否啟動或網路／CORS 設定是否正確。`
    );
  }

  if (!response.ok) {
    throw new Error(
      `AI 端點回傳錯誤（HTTP ${response.status}），請至「設定 -> AI 連線設定」確認端點、模型名稱與 API Key。`
    );
  }

  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const rawContent = data.choices?.[0]?.message?.content;
  if (!rawContent || !rawContent.trim()) {
    throw new Error('AI 服務未回傳任何內容，請確認模型設定後重試。');
  }

  const parsed = extractJsonObject(rawContent) as Record<string, unknown>;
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
      `AI 摘要整理 v${maxVersion + 1}`,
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
