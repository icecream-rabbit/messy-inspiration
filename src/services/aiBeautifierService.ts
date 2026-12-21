import {
  AiConnectionProfile,
  AiFeatureRouting,
  AppLanguage,
  ArchiveBeautifiedData,
  ArchiveBeautifiedStats,
  ArchiveBeautifiedTurn,
  ArchiveRecord,
  ArchiveTableSourceMap,
  ArchiveWordingAudit,
} from '../types/models';
import { resolveReadableArchiveTranscript } from '../utils/conversationFormatter';
import { isLocalEndpointUrl } from './aiBuddyService';
import { stripFormattingMarkersForAudit } from './archiveBeautifier';
import { assertAiModeAllowed, isAiModeRuntimeAllowed } from './workspaceMode';

export type AiBeautifyErrorKind =
  | 'anti_ai_blocked'
  | 'unconfigured'
  | 'timeout'
  | 'aborted'
  | 'http'
  | 'network'
  | 'invalid_response';

export interface AiBeautifyResult {
  ok: boolean;
  data?: ArchiveBeautifiedData;
  error?: string;
  errorKind?: AiBeautifyErrorKind;
}

export interface EligibleBeautifyProfile {
  profile: AiConnectionProfile;
  isLocalModel: boolean;
  isRoutedDefault: boolean;
}

/**
 * Lists user-configured AI endpoints eligible for optional AI-assisted beautification.
 * Strictly prioritizes local models (Ollama / LM Studio / localhost) ahead of external APIs,
 * and never invents or silently injects unconfigured fallback endpoints.
 */
export function listEligibleBeautifyProfiles(
  profiles: AiConnectionProfile[] = [],
  routing: AiFeatureRouting[] = []
): EligibleBeautifyProfile[] {
  if (!isAiModeRuntimeAllowed()) {
    return [];
  }
  const routedSlot = routing.find((r) => r.slot === 'archive_context_reading');
  const routedId = routedSlot?.assignedProfileId ?? null;

  const eligible = profiles
    .filter((p) => {
      if (p.status === 'disabled' || p.status === 'prototype_unconnected') return false;
      if (!p.endpointUrl.trim() || !p.modelIdentifier.trim()) return false;
      return true;
    })
    .map((profile) => {
      const isLocalModel =
        profile.category === 'local_model' || isLocalEndpointUrl(profile.endpointUrl);
      return {
        profile,
        isLocalModel,
        isRoutedDefault: Boolean(routedId && profile.id === routedId),
      };
    });

  // Sort: Local models first -> routed default -> display name
  eligible.sort((a, b) => {
    if (a.isLocalModel !== b.isLocalModel) return a.isLocalModel ? -1 : 1;
    if (a.isRoutedDefault !== b.isRoutedDefault) return a.isRoutedDefault ? -1 : 1;
    return a.profile.displayName.localeCompare(b.profile.displayName);
  });

  return eligible;
}

/**
 * Resolves OpenAI-compatible `/v1/chat/completions` URL from a base endpoint.
 * Supports bare Ollama/LM Studio origins (`http://localhost:11434`), `/v1`, or full path.
 */
export function resolveChatCompletionsEndpoint(baseUrl: string): string {
  const trimmed = baseUrl.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  if (/\/chat\/completions$/i.test(trimmed)) return trimmed;
  if (/\/v1$/i.test(trimmed)) return `${trimmed}/chat/completions`;
  return `${trimmed}/v1/chat/completions`;
}

/**
 * Normalizes text for wording-preservation auditing across AI output.
 * Strips pure Markdown formatting syntax while keeping every word/character intact.
 */
function normalizeForAiWordingAudit(text: string): string {
  return stripFormattingMarkersForAudit(text)
    .replace(/\*\*\*|__|~~|\*\*|`/g, '')
    .replace(/(?<![a-zA-Z0-9])[*_](?=\S)|(?<=\S)[*_](?![a-zA-Z0-9])/g, '')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1')
    .replace(/\s+/g, '')
    .toLowerCase();
}

function buildBigramCounts(str: string): Map<string, number> {
  const map = new Map<string, number>();
  if (str.length < 2) {
    if (str.length === 1) map.set(str, 1);
    return map;
  }
  for (let i = 0; i < str.length - 1; i++) {
    const bg = str.slice(i, i + 2);
    map.set(bg, (map.get(bg) ?? 0) + 1);
  }
  return map;
}

/**
 * Computes Dice bigram similarity between original and AI-formatted wording
 * (ignoring Markdown structural markers) to catch summarization, deletions, or hallucinations.
 */
export function auditAiWordingPreservation(
  originalText: string,
  formattedText: string
): ArchiveWordingAudit {
  const orig = normalizeForAiWordingAudit(originalText);
  const fmt = normalizeForAiWordingAudit(formattedText);

  if (orig === fmt) {
    return { preserved: true, similarity: 1 };
  }
  if (!orig && !fmt) {
    return { preserved: true, similarity: 1 };
  }
  if (!orig || !fmt) {
    return {
      preserved: false,
      similarity: 0,
      note: 'Original or formatted text is empty after stripping formatting markers.',
    };
  }

  const origBigrams = buildBigramCounts(orig);
  const fmtBigrams = buildBigramCounts(fmt);
  let overlap = 0;
  let totalOrig = 0;
  let totalFmt = 0;

  for (const [k, v] of origBigrams.entries()) {
    totalOrig += v;
    const fVal = fmtBigrams.get(k) ?? 0;
    overlap += Math.min(v, fVal);
  }
  for (const v of fmtBigrams.values()) {
    totalFmt += v;
  }

  const similarity = Number(((2 * overlap) / Math.max(1, totalOrig + totalFmt)).toFixed(3));
  const lengthRatio = fmt.length / Math.max(1, orig.length);

  if (similarity >= 0.94 && lengthRatio >= 0.92 && lengthRatio <= 1.12) {
    return { preserved: true, similarity };
  }

  let note = 'Potential wording change detected — please compare with Original before applying.';
  if (lengthRatio < 0.92) {
    note = `Formatted output appears shorter (${Math.round(lengthRatio * 100)}% of original text). Possible omission or summarization.`;
  } else if (lengthRatio > 1.12) {
    note = `Formatted output appears longer (${Math.round(lengthRatio * 100)}% of original text). Possible added text or invented cells.`;
  }

  return {
    preserved: false,
    similarity,
    note,
  };
}

interface ParsedAiTurnPayload {
  formattedContent: string;
  tables: ArchiveTableSourceMap[];
  notes?: string;
  parseFallbackWarning?: string;
}

function safeParseAiTurnResponse(
  rawReply: string,
  originalContent: string
): ParsedAiTurnPayload | null {
  const trimmed = rawReply.trim();
  if (!trimmed) return null;

  const extractCandidateJson = (input: string): string | null => {
    const fenced = input.match(/```(?:json)?\s*\n([\s\S]*?)\n```/i);
    if (fenced && fenced[1].trim().startsWith('{')) return fenced[1].trim();
    const firstBrace = input.indexOf('{');
    const lastBrace = input.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      return input.slice(firstBrace, lastBrace + 1);
    }
    return null;
  };

  const jsonCandidate = extractCandidateJson(trimmed);
  if (jsonCandidate) {
    try {
      const parsed = JSON.parse(jsonCandidate) as {
        formattedContent?: unknown;
        tables?: unknown;
        notes?: unknown;
      };
      if (typeof parsed.formattedContent === 'string' && parsed.formattedContent.trim()) {
        const tables: ArchiveTableSourceMap[] = [];
        if (Array.isArray(parsed.tables)) {
          parsed.tables.forEach((entry, idx) => {
            if (!entry || typeof entry !== 'object') return;
            const tObj = entry as Record<string, unknown>;
            const headers = Array.isArray(tObj.headers)
              ? tObj.headers.map((h) => String(h ?? '').trim())
              : [];
            const rawRows = Array.isArray(tObj.rows) ? tObj.rows : [];
            const rows = rawRows
              .map((r) => {
                if (Array.isArray(r)) {
                  return { cells: r.map((c) => String(c ?? '').trim()) };
                }
                if (r && typeof r === 'object') {
                  const ro = r as Record<string, unknown>;
                  const cells = Array.isArray(ro.cells)
                    ? ro.cells.map((c) => String(c ?? '').trim())
                    : [];
                  const sourceExcerpt =
                    typeof ro.sourceExcerpt === 'string' ? ro.sourceExcerpt : undefined;
                  const sourceLineIndices = Array.isArray(ro.sourceLineIndices)
                    ? ro.sourceLineIndices.filter((n): n is number => typeof n === 'number')
                    : undefined;
                  return { cells, sourceExcerpt, sourceLineIndices };
                }
                return null;
              })
              .filter((r): r is NonNullable<typeof r> => Boolean(r && r.cells.length > 0));

            if (headers.length >= 2 && rows.length >= 1) {
              const conf = tObj.confidence === 'high' ? 'high' : 'medium';
              tables.push({
                tableIndex:
                  typeof tObj.tableIndex === 'number' ? tObj.tableIndex : idx,
                headers,
                rows,
                confidence: conf,
                method: 'ai_inferred',
              });
            }
          });
        }
        return {
          formattedContent: parsed.formattedContent,
          tables,
          notes: typeof parsed.notes === 'string' ? parsed.notes.trim() || undefined : undefined,
        };
      }
    } catch {
      // Fall through to raw Markdown fallback with explicit uncertainty warning
    }
  }

  // Fallback only if model returned non-empty Markdown instead of JSON
  if (trimmed.length >= Math.min(8, originalContent.trim().length)) {
    return {
      formattedContent: trimmed,
      tables: [],
      parseFallbackWarning:
        'Model did not return structured JSON metadata; table source mappings could not be verified.',
    };
  }
  return null;
}

function countMarkdownBlocksQuick(content: string) {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  let headingsCount = 0;
  let listsCount = 0;
  let quotesCount = 0;
  let tablesCount = 0;
  let codeBlocksCount = 0;
  let inFence = false;
  let inList = false;
  let inQuote = false;

  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (trimmed.startsWith('```')) {
      if (!inFence) codeBlocksCount += 1;
      inFence = !inFence;
      inList = false;
      inQuote = false;
      continue;
    }
    if (inFence) continue;
    if (!trimmed) {
      inList = false;
      inQuote = false;
      continue;
    }
    if (/^#{1,6}\s+/.test(trimmed)) {
      headingsCount += 1;
      inList = false;
      inQuote = false;
      continue;
    }
    if (
      trimmed.includes('|') &&
      i + 1 < lines.length &&
      lines[i + 1].trim().includes('|') &&
      lines[i + 1].trim().includes('-') &&
      lines[i + 1]
        .trim()
        .replace(/^\|/, '')
        .replace(/\|$/, '')
        .split('|')
        .every((c) => /^:?-{2,}:?$/.test(c.replace(/\s+/g, '')))
    ) {
      tablesCount += 1;
      inList = false;
      inQuote = false;
      i += 1;
      while (i + 1 < lines.length && lines[i + 1].trim().includes('|')) i += 1;
      continue;
    }
    if (/^([-*•]|\d+[.)])\s+/.test(trimmed)) {
      if (!inList) listsCount += 1;
      inList = true;
      inQuote = false;
      continue;
    }
    if (trimmed.startsWith('> ')) {
      if (!inQuote) quotesCount += 1;
      inQuote = true;
      inList = false;
      continue;
    }
    inList = false;
    inQuote = false;
  }

  return { headingsCount, listsCount, quotesCount, tablesCount, codeBlocksCount };
}

function getLocalizedError(
  kind: AiBeautifyErrorKind,
  language: AppLanguage,
  detail?: string
): string {
  const isZhTw = language === 'zh-TW';
  const isZhCn = language === 'zh-CN';
  const isJa = language === 'ja';
  const isKo = language === 'ko';

  if (kind === 'anti_ai_blocked') {
    if (isZhTw) return '目前已啟用「反 AI 模式」，無法執行 AI 輔助排版。請使用「本機確定性排版」，或在設定中切換模式。';
    if (isZhCn) return '当前已启用“反 AI 模式”，无法执行 AI 辅助排版。请使用“本地确定性排版”，或在设置中切换模式。';
    if (isJa) return '反 AI モードが有効なため、AI 補助整形は実行できません。「ローカル決定論的整形」をご利用ください。';
    if (isKo) return '반 AI 모드가 활성화되어 있어 AI 보조 서식 정리를 실행할 수 없습니다. 로컬 결정론적 정리를 사용해 주세요.';
    return 'AI-assisted beautification is disabled while Anti-AI Mode is active. Use Deterministic (Local) mode instead.';
  }
  if (kind === 'unconfigured') {
    if (isZhTw) return '尚未設定可用的本機或外部 AI 模型端點。不會自動改用任何外部服務。請前往「設定 → AI 連線設定」設定 Ollama / LM Studio 或其他端點，或使用本機確定性排版。';
    if (isZhCn) return '尚未配置可用的本地或外部 AI 模型端点。不会自动改用任何外部服务。请前往“设置 → AI 连接设置”配置 Ollama / LM Studio 或其他端点，或使用本地确定性排版。';
    if (isJa) return '利用可能なローカル／外部 AI モデルが設定されていません。外部サービスへ自動フォールバックしません。「設定 → AI 接続設定」から設定するか、ローカル整形をご利用ください。';
    if (isKo) return '사용 가능한 로컬 또는 외부 AI 모델이 설정되지 않았습니다. 외부 서비스로 자동 전환하지 않습니다. 설정 → AI 연결 설정에서 모델을 구성해 주세요.';
    return 'No configured local or external AI model is available. No silent fallback will occur. Configure Ollama / LM Studio or another endpoint in Settings → AI Connections, or use Deterministic (Local) mode.';
  }
  if (kind === 'timeout') {
    if (isZhTw) return `AI 輔助排版逾時（${detail ?? ''}）。原本的對話資料未受任何更動。`;
    if (isZhCn) return `AI 辅助排版超时（${detail ?? ''}）。原始对话数据未受任何改动。`;
    if (isJa) return `AI 補助整形がタイムアウトしました（${detail ?? ''}）。元の会話データは変更されていません。`;
    if (isKo) return `AI 보조 서식 정리가 시간 초과되었습니다(${detail ?? ''}). 원본 대화는 변경되지 않았습니다.`;
    return `AI-assisted beautification timed out (${detail ?? 'request exceeded limit'}). Your original conversation was not modified.`;
  }
  if (kind === 'aborted') {
    if (isZhTw) return '已取消 AI 輔助排版。原本的對話資料未受任何更動。';
    if (isZhCn) return '已取消 AI 辅助排版。原始对话数据未受任何改动。';
    if (isJa) return 'AI 補助整形をキャンセルしました。元の会話データは変更されていません。';
    if (isKo) return 'AI 보조 서식 정리가 취소되었습니다. 원본 대화는 변경되지 않았습니다.';
    return 'AI-assisted beautification was cancelled. Your original conversation was not modified.';
  }
  if (kind === 'http') {
    if (isZhTw) return `模型端點回傳錯誤（${detail ?? 'HTTP error'}）。原本的對話資料未受更動。`;
    if (isZhCn) return `模型端点返回错误（${detail ?? 'HTTP error'}）。原始对话数据未受改动。`;
    if (isJa) return `モデルエンドポイントがエラーを返しました（${detail ?? 'HTTP error'}）。元のデータは変更されていません。`;
    if (isKo) return `모델 엔드포인트에서 오류를 반환했습니다(${detail ?? 'HTTP error'}). 원본 데이터는 변경되지 않았습니다.`;
    return `The model endpoint returned an error (${detail ?? 'HTTP error'}). Your original conversation was not modified.`;
  }
  if (kind === 'invalid_response') {
    if (isZhTw) return `模型回覆內容無法解析為有效排版結果（${detail ?? ''}）。原本的對話資料未受更動。`;
    if (isZhCn) return `模型回复内容无法解析为有效排版结果（${detail ?? ''}）。原始对话数据未受改动。`;
    if (isJa) return `モデル応答を有効な整形結果として解析できませんでした（${detail ?? ''}）。元のデータは変更されていません。`;
    if (isKo) return `모델 응답을 유효한 서식 결과로 해석할 수 없습니다(${detail ?? ''}). 원본 데이터는 변경되지 않았습니다.`;
    return `The model response could not be parsed into valid formatted output (${detail ?? 'empty or malformed reply'}). Your original conversation was not modified.`;
  }
  // network
  if (isZhTw) return `無法連線至所選的模型端點（${detail ?? 'network error'}）。請確認本機模型服務（Ollama / LM Studio）是否啟動，原本的對話資料未受更動。`;
  if (isZhCn) return `无法连接至所选的模型端点（${detail ?? 'network error'}）。请确认本地模型服务（Ollama / LM Studio）是否启动，原始对话数据未受改动。`;
  if (isJa) return `選択したモデルエンドポイントに接続できませんでした（${detail ?? 'network error'}）。Ollama / LM Studio の起動状態を確認してください。元のデータは変更されていません。`;
  if (isKo) return `선택한 모델 엔드포인트에 연결하지 못했습니다(${detail ?? 'network error'}). Ollama / LM Studio 실행 상태를 확인해 주세요. 원본 데이터는 변경되지 않았습니다.`;
  return `Could not reach the selected model endpoint (${detail ?? 'network error'}). Check that your local server (Ollama / LM Studio) is running. Your original conversation was not modified.`;
}

const STRICT_BEAUTIFY_SYSTEM_PROMPT = `You are a strict document structure formatter for archived chat transcripts.
Your ONLY job is to recover Markdown formatting (headings, paragraphs, nested lists, blockquotes, fenced code blocks, and GFM tables) from the provided message text.

NON-NEGOTIABLE RULES:
1. NEVER summarize, paraphrase, translate, rewrite, fix grammar, or change ANY word, name, number, or punctuation.
2. NEVER delete any line, sentence, or detail.
3. NEVER invent table headers, cell values, labels, or explanations not present in the original text.
4. Keep empty table cells empty. Escape literal pipe characters inside cells as \\|.
5. If a block is ambiguous or does NOT clearly form a table, keep it as ordinary text/paragraphs and explain briefly in "notes".
6. Preserve the original language (e.g., Traditional Chinese stays Traditional Chinese).

Respond ONLY with a valid JSON object matching this exact schema:
{
  "formattedContent": "<the exact original text with Markdown structure restored>",
  "tables": [
    {
      "tableIndex": 0,
      "headers": ["col1", "col2"],
      "rows": [
        { "cells": ["val1", "val2"], "sourceExcerpt": "<verbatim original line>" }
      ],
      "confidence": "high" | "medium"
    }
  ],
  "notes": "<optional brief note if anything was ambiguous>"
}`;

/**
 * Optional, explicitly user-triggered AI-assisted structural beautification.
 * - Never mutates `record` directly: returns a proposed `ArchiveBeautifiedData` for Preview.
 * - Prioritizes local models (caller picks from `listEligibleBeautifyProfiles`).
 * - Respects Anti-AI Mode strictly via `assertAiModeAllowed()`.
 * - Never falls back silently to external APIs.
 */
export async function runAiAssistedBeautification(params: {
  record: ArchiveRecord;
  profile: AiConnectionProfile | null | undefined;
  sourceVersion?: 'raw' | 'edited';
  userLabel?: string;
  assistantLabel?: string;
  systemLabel?: string;
  language?: AppLanguage;
  signal?: AbortSignal;
  timeoutMs?: number;
  onProgress?: (progress: { current: number; total: number }) => void;
}): Promise<AiBeautifyResult> {
  const language: AppLanguage = params.language ?? 'en';

  try {
    assertAiModeAllowed();
  } catch {
    return {
      ok: false,
      errorKind: 'anti_ai_blocked',
      error: getLocalizedError('anti_ai_blocked', language),
    };
  }

  const profile = params.profile;
  if (
    !profile ||
    profile.status === 'disabled' ||
    profile.status === 'prototype_unconnected' ||
    !profile.endpointUrl.trim() ||
    !profile.modelIdentifier.trim()
  ) {
    return {
      ok: false,
      errorKind: 'unconfigured',
      error: getLocalizedError('unconfigured', language),
    };
  }

  const endpoint = resolveChatCompletionsEndpoint(profile.endpointUrl);
  if (!endpoint) {
    return {
      ok: false,
      errorKind: 'unconfigured',
      error: getLocalizedError('unconfigured', language),
    };
  }

  const { record } = params;
  const useEdited =
    params.sourceVersion === 'edited'
      ? Boolean(record.editedMessages)
      : params.sourceVersion === 'raw'
        ? false
        : Boolean(record.editedMessages);

  const sourceVersionUsed: 'raw' | 'edited' = useEdited ? 'edited' : 'raw';
  const sourceMessages = useEdited
    ? record.editedMessages ?? record.rawMessages
    : record.rawMessages;

  const resolved = resolveReadableArchiveTranscript(record, sourceMessages, {
    userLabel: params.userLabel ?? 'User',
    assistantLabel:
      params.assistantLabel ?? record.providerMeta?.providerName ?? 'Assistant',
    systemLabel: params.systemLabel ?? 'System',
  });

  const isLocalModel =
    profile.category === 'local_model' || isLocalEndpointUrl(profile.endpointUrl);
  const timeoutMs = params.timeoutMs ?? (isLocalModel ? 45000 : 30000);
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (profile.apiKeySecret?.trim()) {
    headers.Authorization = `Bearer ${profile.apiKeySecret.trim()}`;
  }

  const totalStats: ArchiveBeautifiedStats = {
    turnCount: resolved.turns.length,
    headingsCount: 0,
    listsCount: 0,
    quotesCount: 0,
    tablesCount: 0,
    codeBlocksCount: 0,
    ambiguousParagraphsPreserved: 0,
    ambiguousTablesPreserved: 0,
  };

  const warnings: string[] = [];
  let hasUncertainFormatting = false;
  const outTurns: ArchiveBeautifiedTurn[] = [];

  for (let idx = 0; idx < resolved.turns.length; idx++) {
    const turn = resolved.turns[idx];
    params.onProgress?.({ current: idx + 1, total: resolved.turns.length });

    // Skip empty/tiny single-line turns without calling the model unnecessarily
    const trimmedOrig = turn.content.trim();
    if (!trimmedOrig || (trimmedOrig.length < 24 && !trimmedOrig.includes('\n'))) {
      outTurns.push({
        key: turn.key || `${turn.sourceMessageId}__ai_${idx}`,
        sourceMessageId: turn.sourceMessageId,
        isPrimaryTurnForSource: turn.isPrimaryTurnForSource,
        turnNumber: idx + 1,
        role: turn.role,
        speakerName: turn.speakerName,
        modelName: turn.modelName,
        timestamp: turn.timestamp,
        content: turn.content,
        attachmentNames: turn.attachmentNames,
        recoveredHeadingCount: 0,
        recoveredListCount: 0,
        recoveredQuoteCount: 0,
        recoveredTableCount: 0,
        recoveredCodeCount: 0,
        wordingAudit: { preserved: true, similarity: 1 },
        isUncertain: false,
      });
      continue;
    }

    const controller = new AbortController();
    let timedOut = false;
    const onExternalAbort = () => controller.abort();
    if (params.signal) {
      if (params.signal.aborted) {
        return {
          ok: false,
          errorKind: 'aborted',
          error: getLocalizedError('aborted', language),
        };
      }
      params.signal.addEventListener('abort', onExternalAbort, { once: true });
    }
    const timer = globalThis.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);

    try {
      assertAiModeAllowed();
      const res = await fetch(endpoint, {
        method: 'POST',
        headers,
        signal: controller.signal,
        body: JSON.stringify({
          model: profile.modelIdentifier.trim(),
          temperature: 0,
          messages: [
            { role: 'system', content: STRICT_BEAUTIFY_SYSTEM_PROMPT },
            {
              role: 'user',
              content: `Restore Markdown structure for turn #${idx + 1} without altering any wording:\n\n<<<ORIGINAL_TEXT\n${turn.content}\nORIGINAL_TEXT>>>`,
            },
          ],
        }),
      });

      if (!res.ok) {
        let detail = `HTTP ${res.status}`;
        try {
          const errText = await res.text();
          if (errText && errText.length < 180) {
            detail = `${detail}: ${errText}`;
          }
        } catch {
          // keep HTTP status only
        }
        return {
          ok: false,
          errorKind: 'http',
          error: getLocalizedError('http', language, detail),
        };
      }

      const json = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const rawReply = json.choices?.[0]?.message?.content;
      if (typeof rawReply !== 'string' || !rawReply.trim()) {
        return {
          ok: false,
          errorKind: 'invalid_response',
          error: getLocalizedError('invalid_response', language, 'empty reply'),
        };
      }

      const parsed = safeParseAiTurnResponse(rawReply, turn.content);
      if (!parsed) {
        return {
          ok: false,
          errorKind: 'invalid_response',
          error: getLocalizedError('invalid_response', language, 'unparseable output'),
        };
      }

      const wordingAudit = auditAiWordingPreservation(
        turn.content,
        parsed.formattedContent
      );
      const blockCounts = countMarkdownBlocksQuick(parsed.formattedContent);
      const hasMediumTable = parsed.tables.some((t) => t.confidence === 'medium');
      const isTurnUncertain =
        !wordingAudit.preserved ||
        hasMediumTable ||
        Boolean(parsed.parseFallbackWarning);

      if (isTurnUncertain) {
        hasUncertainFormatting = true;
      }
      if (!wordingAudit.preserved && wordingAudit.note) {
        warnings.push(`Turn #${idx + 1}: ${wordingAudit.note}`);
      }
      if (parsed.parseFallbackWarning) {
        warnings.push(`Turn #${idx + 1}: ${parsed.parseFallbackWarning}`);
      }

      totalStats.headingsCount += blockCounts.headingsCount;
      totalStats.listsCount += blockCounts.listsCount;
      totalStats.quotesCount += blockCounts.quotesCount;
      totalStats.tablesCount += blockCounts.tablesCount;
      totalStats.codeBlocksCount += blockCounts.codeBlocksCount;

      outTurns.push({
        key: turn.key || `${turn.sourceMessageId}__ai_${idx}`,
        sourceMessageId: turn.sourceMessageId,
        isPrimaryTurnForSource: turn.isPrimaryTurnForSource,
        turnNumber: idx + 1,
        role: turn.role,
        speakerName: turn.speakerName,
        modelName: turn.modelName,
        timestamp: turn.timestamp,
        content: parsed.formattedContent,
        attachmentNames: turn.attachmentNames,
        recoveredHeadingCount: blockCounts.headingsCount,
        recoveredListCount: blockCounts.listsCount,
        recoveredQuoteCount: blockCounts.quotesCount,
        recoveredTableCount: blockCounts.tablesCount,
        recoveredCodeCount: blockCounts.codeBlocksCount,
        tableSourceMaps: parsed.tables.length > 0 ? parsed.tables : undefined,
        aiNotes: parsed.notes,
        wordingAudit,
        isUncertain: isTurnUncertain,
      });
    } catch (err) {
      if (timedOut) {
        return {
          ok: false,
          errorKind: 'timeout',
          error: getLocalizedError('timeout', language, `${Math.round(timeoutMs / 1000)}s`),
        };
      }
      if (params.signal?.aborted) {
        return {
          ok: false,
          errorKind: 'aborted',
          error: getLocalizedError('aborted', language),
        };
      }
      const rawMsg = err instanceof Error ? err.message : 'Network error';
      return {
        ok: false,
        errorKind: 'network',
        error: getLocalizedError('network', language, rawMsg),
      };
    } finally {
      globalThis.clearTimeout(timer);
      if (params.signal) {
        params.signal.removeEventListener('abort', onExternalAbort);
      }
    }
  }

  return {
    ok: true,
    data: {
      version: 1,
      createdAt: Date.now(),
      mode: 'ai_assisted',
      provenance: 'ai_assisted',
      sourceFormat: resolved.detectedFormat,
      sourceVersionUsed,
      hasUncertainFormatting,
      aiModelMeta: {
        profileId: profile.id,
        providerName: profile.displayName,
        modelIdentifier: profile.modelIdentifier.trim(),
        isLocalModel,
      },
      warnings: warnings.length > 0 ? warnings : undefined,
      stats: totalStats,
      turns: outTurns,
    },
  };
}
