import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Archive,
  ArchiveRestore,
  Bot,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  FileText,
  Folder,
  FolderKanban,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Shield,
  ShieldOff,
  Sparkles,
  Star,
  StickyNote,
  Tag,
  Trash2,
  User,
  Wand2,
  X,
} from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext';
import {
  AiConnectionProfile,
  AppLanguage,
  ArchiveFolder,
  ArchiveMessage,
  ArchiveProject,
  ArchiveRecord,
  ArchiveTag,
  ContentStatus,
  MessageAnnotation,
} from '../../types/models';
import { beautifyArchiveRecord } from '../../services/archiveBeautifier';
import { getExternalPlatformLabels } from '../../services/archiveImporter';
import {
  DEFAULT_BUDDY_ID,
  isArchiveMessageAuthorisedForBuddy,
  isArchiveWholeAuthorisedForBuddy,
} from '../../services/buddyContextService';
import {
  normalizeSearchQuery,
  stepSearchMatchIndex,
} from '../../utils/archiveSearch';
import { copyTextToClipboard } from '../../utils/clipboard';
import {
  formatArchiveRecordAsJson,
  formatArchiveRecordAsTxt,
  resolveReadableArchiveTranscript,
  sanitizeExportFilename,
} from '../../utils/conversationFormatter';
import { formatFullDateTime } from '../../utils/formatters';
import { MessageAnnotationsBlock } from '../shared/MessageAnnotationsBlock';
import {
  HighlightedPlainText,
  ReadableMessageBody,
} from '../shared/ReadableMessageBody';

function getReaderEnhanceLabels(lang: AppLanguage) {
  if (lang === 'zh-TW') {
    return {
      beautifyBtn: '一鍵美化排版',
      rebeautifyBtn: '重新美化',
      clearBeautifyBtn: '移除美化檢視',
      beautifiedTab: '美化排版',
      readableTab: '標準檢視',
      rawTab: '原始內容',
      searchPlaceholder: '搜尋此對話內容…',
      searchAria: '搜尋此對話',
      prevMatch: '上一個符合項目',
      nextMatch: '下一個符合項目',
      clearSearch: '清除搜尋',
      noMatches: '無符合項目',
      structuredTitle: '已保留原始結構化資料',
      structuredDesc:
        '此美化檢視來自匯入的 JSON 結構化對話資料，未改動任何原文、順序或權限。',
      plaintextTitle: '依純文字保守還原排版',
      plaintextDesc:
        '僅依據明顯的換行、項目符號、編號與標題線索重建排版，未刪減或改寫任何文字。若部分段落不確定，建議切換至「原始內容」核對。',
      inspectRawBtn: '檢視原始內容',
      rawNotice: '顯示未經美化改動的原始訊息內容（仍支援搜尋與高亮）。',
      beautifyDoneNotice: '已產生獨立的美化排版檢視，原始資料與權限皆完整保留。',
      statsSummary: (h: number, l: number, q: number, t: number, c: number, a: number, at: number) =>
        [
          h > 0 ? `${h} 標題` : '',
          l > 0 ? `${l} 清單` : '',
          q > 0 ? `${q} 引用` : '',
          t > 0 ? `${t} 表格` : '',
          c > 0 ? `${c} 程式碼區塊` : '',
          a > 0 ? `${a} 段落保守保留` : '',
          at > 0 ? `${at} 疑似表格因欄位不明確已保留原文` : '',
        ]
          .filter(Boolean)
          .join(' · '),
      uncertainBadge: '含不確定段落',
      localOnlyBadge: '本機運算・未上傳 AI',
      copyFailed: '複製失敗',
    };
  }
  if (lang === 'zh-CN') {
    return {
      beautifyBtn: '一键美化排版',
      rebeautifyBtn: '重新美化',
      clearBeautifyBtn: '移除美化视图',
      beautifiedTab: '美化排版',
      readableTab: '标准视图',
      rawTab: '原始内容',
      searchPlaceholder: '搜索此对话内容…',
      searchAria: '搜索此对话',
      prevMatch: '上一个匹配项',
      nextMatch: '下一个匹配项',
      clearSearch: '清除搜索',
      noMatches: '无匹配项',
      structuredTitle: '已保留原始结构化数据',
      structuredDesc:
        '此美化视图来自导入的 JSON 结构化对话数据，未改动任何原文、顺序或权限。',
      plaintextTitle: '依纯文本保守还原排版',
      plaintextDesc:
        '仅依据明显的换行、列表与标题线索重建排版，未删减或改写任何文字。若部分段落不确定，建议切换至「原始内容」核对。',
      inspectRawBtn: '查看原始内容',
      rawNotice: '显示未经美化改动的原始消息内容（仍支持搜索与高亮）。',
      beautifyDoneNotice: '已生成独立的美化排版视图，原始数据与权限均完整保留。',
      statsSummary: (h: number, l: number, q: number, t: number, c: number, a: number, at: number) =>
        [
          h > 0 ? `${h} 标题` : '',
          l > 0 ? `${l} 列表` : '',
          q > 0 ? `${q} 引用` : '',
          t > 0 ? `${t} 表格` : '',
          c > 0 ? `${c} 代码块` : '',
          a > 0 ? `${a} 段落保守保留` : '',
          at > 0 ? `${at} 疑似表格因列边界不明确已保留原文` : '',
        ]
          .filter(Boolean)
          .join(' · '),
      uncertainBadge: '含不确定段落',
      localOnlyBadge: '本地处理・未上传 AI',
      copyFailed: '复制失败',
    };
  }
  if (lang === 'ja') {
    return {
      beautifyBtn: '会話を整形',
      rebeautifyBtn: '再整形',
      clearBeautifyBtn: '整形表示を削除',
      beautifiedTab: '整形表示',
      readableTab: '標準表示',
      rawTab: '原本 / Raw',
      searchPlaceholder: 'この会話を検索…',
      searchAria: '会話内検索',
      prevMatch: '前の一致',
      nextMatch: '次の一致',
      clearSearch: '検索をクリア',
      noMatches: '一致なし',
      structuredTitle: '構造化ソースデータを保持しました',
      structuredDesc:
        'JSON の構造化データから元の文章・順序・権限を変更せずに表示しています。',
      plaintextTitle: 'プレーンテキストから控えめに復元',
      plaintextDesc:
        '改行・箇条書き・番号・見出しの手がかりのみを使って整形しました。本文は変更していません。不明確な箇所は「原本 / Raw」で確認してください。',
      inspectRawBtn: '原本を確認',
      rawNotice: '未加工の元メッセージを表示中（検索・ハイライト対応）。',
      beautifyDoneNotice: '別の整形表示を保存しました。元データと権限は保持されています。',
      statsSummary: (h: number, l: number, q: number, t: number, c: number, a: number, at: number) =>
        [
          h > 0 ? `見出し ${h}` : '',
          l > 0 ? `リスト ${l}` : '',
          q > 0 ? `引用 ${q}` : '',
          t > 0 ? `表 ${t}` : '',
          c > 0 ? `コード ${c}` : '',
          a > 0 ? `本文保持 ${a}` : '',
          at > 0 ? `不明確な表形式 ${at} 件を原文保持` : '',
        ]
          .filter(Boolean)
          .join(' · '),
      uncertainBadge: '要確認箇所あり',
      localOnlyBadge: 'ローカル処理・AI送信なし',
      copyFailed: 'コピー失敗',
    };
  }
  if (lang === 'ko') {
    return {
      beautifyBtn: '대화 서식 정리',
      rebeautifyBtn: '다시 정리',
      clearBeautifyBtn: '정리 보기 제거',
      beautifiedTab: '서식 정리',
      readableTab: '기본 보기',
      rawTab: '원본 / Raw',
      searchPlaceholder: '이 대화에서 검색…',
      searchAria: '대화 내 검색',
      prevMatch: '이전 일치',
      nextMatch: '다음 일치',
      clearSearch: '검색 지우기',
      noMatches: '일치 없음',
      structuredTitle: '구조화된 원본 데이터를 유지했습니다',
      structuredDesc:
        'JSON 구조화 데이터를 기반으로 원문, 순서, 권한을 변경하지 않고 표시합니다.',
      plaintextTitle: '일반 텍스트에서 보수적으로 복원',
      plaintextDesc:
        '명확한 줄바꿈, 목록, 제목 단서만 사용해 서식을 복원했으며 원문은 변경하지 않았습니다. 불확실한 부분은 원본 보기에서 확인하세요.',
      inspectRawBtn: '원본 확인',
      rawNotice: '가공되지 않은 원본 메시지를 표시합니다(검색 및 강조 지원).',
      beautifyDoneNotice: '별도의 서식 정리 보기가 저장되었습니다. 원본과 권한은 그대로 유지됩니다.',
      statsSummary: (h: number, l: number, q: number, t: number, c: number, a: number, at: number) =>
        [
          h > 0 ? `제목 ${h}` : '',
          l > 0 ? `목록 ${l}` : '',
          q > 0 ? `인용 ${q}` : '',
          t > 0 ? `표 ${t}` : '',
          c > 0 ? `코드 ${c}` : '',
          a > 0 ? `보존 문단 ${a}` : '',
          at > 0 ? `모호한 표 형식 ${at}개 원문 유지` : '',
        ]
          .filter(Boolean)
          .join(' · '),
      uncertainBadge: '확인 필요',
      localOnlyBadge: '로컬 처리・AI 전송 없음',
      copyFailed: '복사 실패',
    };
  }
  return {
    beautifyBtn: 'Beautify Conversation',
    rebeautifyBtn: 'Re-beautify',
    clearBeautifyBtn: 'Remove beautified view',
    beautifiedTab: 'Beautified',
    readableTab: 'Original',
    rawTab: 'Raw Source',
    searchPlaceholder: 'Search in conversation…',
    searchAria: 'Search in conversation',
    prevMatch: 'Previous match',
    nextMatch: 'Next match',
    clearSearch: 'Clear search',
    noMatches: 'No matches',
    structuredTitle: 'Structured source preserved',
    structuredDesc:
      'Formatting is preserved directly from the structured JSON source. Original wording, order, metadata, and permissions are untouched.',
    plaintextTitle: 'Reconstructed conservatively from plain text',
    plaintextDesc:
      'Only clear line breaks, lists, quotes, code blocks, and headings were restored without rewriting or removing any text. Check Raw Source if formatting looks uncertain.',
    inspectRawBtn: 'View Raw Source',
    rawNotice: 'Showing unmodified original message text (search & highlight supported).',
    beautifyDoneNotice:
      'Saved a separate beautified view. Original imported messages and permissions remain untouched.',
    statsSummary: (h: number, l: number, q: number, t: number, c: number, a: number, at: number) =>
      [
        h > 0 ? `${h} heading${h === 1 ? '' : 's'}` : '',
        l > 0 ? `${l} list${l === 1 ? '' : 's'}` : '',
        q > 0 ? `${q} quote${q === 1 ? '' : 's'}` : '',
        t > 0 ? `${t} table${t === 1 ? '' : 's'}` : '',
        c > 0 ? `${c} code block${c === 1 ? '' : 's'}` : '',
        a > 0 ? `${a} kept as plain text` : '',
        at > 0 ? `${at} ambiguous table-like block${at === 1 ? '' : 's'} kept as text` : '',
      ]
        .filter(Boolean)
        .join(' · '),
    uncertainBadge: 'Review uncertain parts',
    localOnlyBadge: 'Local-only · No AI sent',
    copyFailed: 'Copy failed',
  };
}

interface ArchiveDetailPageProps {
  record: ArchiveRecord;
  projects: ArchiveProject[];
  folders: ArchiveFolder[];
  tags: ArchiveTag[];
  messageAnnotations?: MessageAnnotation[];
  aiConnections?: AiConnectionProfile[];
  initialSearchQuery?: string;
  onCreateTag: (name: string) => ArchiveTag | null;
  onEnterEditMode: () => void;
  onUpdateRecord: (updated: ArchiveRecord) => void;
  onDeleteRecord: (id: string) => void;
  onSaveAnnotation?: (ann: MessageAnnotation) => void;
  onDeleteAnnotation?: (id: string) => void;
}

export const ArchiveDetailPage: React.FC<ArchiveDetailPageProps> = ({
  record,
  projects,
  folders,
  tags,
  messageAnnotations = [],
  aiConnections = [],
  initialSearchQuery = '',
  onCreateTag,
  onEnterEditMode,
  onUpdateRecord,
  onDeleteRecord,
  onSaveAnnotation,
  onDeleteAnnotation,
}) => {
  const { language, t } = useI18n();
  const d = t.archive.detail;
  const rx = useMemo(() => getReaderEnhanceLabels(language), [language]);
  const platformLabels = useMemo(
    () => getExternalPlatformLabels(language),
    [language]
  );
  const [targetBuddyId, setTargetBuddyId] = useState<string>('__all__');

  const [viewVersion, setViewVersion] = useState<'working' | 'original'>(
    record.editedMessages ? 'working' : 'original'
  );
  const [readingMode, setReadingMode] = useState<'beautified' | 'readable' | 'raw'>(
    record.beautifiedData ? 'beautified' : 'readable'
  );
  const [beautifyNotice, setBeautifyNotice] = useState(false);

  // In-conversation Search & Highlight state
  const [searchQuery, setSearchQuery] = useState<string>(() =>
    normalizeSearchQuery(initialSearchQuery)
  );
  const lastInitialSearchRef = useRef<string>(normalizeSearchQuery(initialSearchQuery));
  const [activeMatchIndex, setActiveMatchIndex] = useState<number>(-1);
  const [domMatchCount, setDomMatchCount] = useState<number>(0);
  const transcriptContainerRef = useRef<HTMLDivElement | null>(null);
  const prevQueryForResetRef = useRef<string>(normalizeSearchQuery(initialSearchQuery));

  useEffect(() => {
    const incoming = normalizeSearchQuery(initialSearchQuery);
    if (incoming !== lastInitialSearchRef.current) {
      lastInitialSearchRef.current = incoming;
      if (incoming) {
        setSearchQuery(incoming);
      }
    }
  }, [initialSearchQuery]);

  const [copiedNotice, setCopiedNotice] = useState(false);
  const [copiedTurnKey, setCopiedTurnKey] = useState<string | null>(null);
  const [copyFailedTurnKey, setCopyFailedTurnKey] = useState<string | null>(null);
  const [buddyPermsOpen, setBuddyPermsOpen] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [summaryNotice, setSummaryNotice] = useState(false);
  const [showNotePanel, setShowNotePanel] = useState(Boolean(record.userNotes));
  const [confirmDeleteRecord, setConfirmDeleteRecord] = useState(false);

  // Selection mode state
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedMsgIds, setSelectedMsgIds] = useState<string[]>([]);
  const [confirmDeleteMessages, setConfirmDeleteMessages] = useState(false);
  const [inlineTagInput, setInlineTagInput] = useState('');

  const availableFolders = useMemo(() => {
    const recProjectId = record.projectId || null;
    if (!recProjectId) return folders;
    return folders.filter((f) => !f.projectId || f.projectId === recProjectId);
  }, [folders, record.projectId]);

  const recordTagIds = record.tagIds ?? [];
  const assignedTags = useMemo(
    () => tags.filter((tg) => recordTagIds.includes(tg.id)),
    [tags, recordTagIds]
  );
  const unassignedTags = useMemo(
    () => tags.filter((tg) => !recordTagIds.includes(tg.id)),
    [tags, recordTagIds]
  );

  const handleAssignProject = (nextProjectId: string) => {
    const normalizedProj = nextProjectId || null;
    const currentFolder = folders.find((f) => f.id === record.folderId);
    const keepFolder =
      !currentFolder ||
      !currentFolder.projectId ||
      currentFolder.projectId === normalizedProj;
    onUpdateRecord({
      ...record,
      projectId: normalizedProj,
      folderId: keepFolder ? record.folderId ?? null : null,
      projectAssignmentOrigin: 'manual',
      updatedAt: Date.now(),
    });
  };

  const handleAssignFolder = (nextFolderId: string) => {
    const normalizedFolderId = nextFolderId || null;
    const targetFolder = normalizedFolderId
      ? folders.find((f) => f.id === normalizedFolderId)
      : null;
    const nextProjectId =
      targetFolder && targetFolder.projectId
        ? targetFolder.projectId
        : record.projectId ?? null;
    onUpdateRecord({
      ...record,
      folderId: normalizedFolderId,
      projectId: nextProjectId,
      projectAssignmentOrigin:
        nextProjectId !== (record.projectId ?? null)
          ? 'manual'
          : record.projectAssignmentOrigin,
      updatedAt: Date.now(),
    });
  };

  const handleToggleTagOnRecord = (tagId: string) => {
    const exists = recordTagIds.includes(tagId);
    const nextTagIds = exists
      ? recordTagIds.filter((id) => id !== tagId)
      : [...recordTagIds, tagId];
    onUpdateRecord({
      ...record,
      tagIds: nextTagIds,
      updatedAt: Date.now(),
    });
  };

  const handleInlineAddTag = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = inlineTagInput.trim().replace(/^#/, '');
    if (!clean) return;
    const existing = tags.find(
      (tg) => tg.name.toLowerCase() === clean.toLowerCase()
    );
    const tagObj = existing ?? onCreateTag(clean);
    if (tagObj && !recordTagIds.includes(tagObj.id)) {
      onUpdateRecord({
        ...record,
        tagIds: [...recordTagIds, tagObj.id],
        updatedAt: Date.now(),
      });
    }
    setInlineTagInput('');
  };

  const hasEditedVersion = Boolean(record.editedMessages);
  const displayTitle =
    viewVersion === 'working' && record.editedTitle
      ? record.editedTitle
      : record.title;
  const displayMessages: ArchiveMessage[] =
    viewVersion === 'working' && record.editedMessages
      ? record.editedMessages
      : record.rawMessages;

  // Non-destructive render-time decoding for legacy single-blob JSON/TXT records
  const resolvedTranscript = useMemo(
    () =>
      resolveReadableArchiveTranscript(record, displayMessages, {
        userLabel: d.speakerUser,
        assistantLabel: platformLabels[record.sourcePlatform ?? 'other'] || d.speakerAi,
        systemLabel: d.speakerSystem,
      }),
    [record, displayMessages, d.speakerUser, d.speakerAi, d.speakerSystem, platformLabels]
  );

  const effectiveReadingMode: 'beautified' | 'readable' | 'raw' =
    readingMode === 'beautified' && !record.beautifiedData
      ? 'readable'
      : readingMode;

  const activeTurns = useMemo(() => {
    if (effectiveReadingMode === 'beautified' && record.beautifiedData) {
      return record.beautifiedData.turns;
    }
    return resolvedTranscript.turns;
  }, [effectiveReadingMode, record.beautifiedData, resolvedTranscript.turns]);

  const effectiveSearchQuery = useMemo(
    () => normalizeSearchQuery(searchQuery),
    [searchQuery]
  );

  // Keep DOM match count strictly synchronized with rendered <mark> elements
  useEffect(() => {
    if (!effectiveSearchQuery) {
      setDomMatchCount(0);
      setActiveMatchIndex(-1);
      prevQueryForResetRef.current = '';
      return;
    }
    const container = transcriptContainerRef.current;
    const nodes = container
      ? container.querySelectorAll<HTMLElement>('[data-search-match-index]')
      : null;
    const count = nodes ? nodes.length : 0;
    setDomMatchCount(count);
    const queryChanged = prevQueryForResetRef.current !== effectiveSearchQuery;
    prevQueryForResetRef.current = effectiveSearchQuery;
    if (count === 0) {
      setActiveMatchIndex(-1);
    } else if (queryChanged) {
      setActiveMatchIndex(0);
    } else {
      setActiveMatchIndex((prev) =>
        prev < 0 || prev >= count ? 0 : prev
      );
    }
  }, [effectiveSearchQuery, effectiveReadingMode, viewVersion, record.id, record.beautifiedData, displayMessages.length]);

  // Smoothly scroll the active highlighted occurrence into view
  useEffect(() => {
    if (!effectiveSearchQuery || domMatchCount <= 0 || activeMatchIndex < 0) {
      return;
    }
    const container = transcriptContainerRef.current;
    if (!container) return;
    const target = container.querySelector<HTMLElement>(
      `[data-search-match-index="${activeMatchIndex}"]`
    );
    if (target && typeof target.scrollIntoView === 'function') {
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [activeMatchIndex, domMatchCount, effectiveReadingMode, effectiveSearchQuery]);

  const handleStepMatch = (direction: 'next' | 'prev') => {
    if (domMatchCount <= 0) return;
    setActiveMatchIndex((prev) =>
      stepSearchMatchIndex(prev, domMatchCount, direction)
    );
  };

  const handleBeautifyConversation = () => {
    const platLabel = platformLabels[record.sourcePlatform ?? 'other'] || d.speakerAi;
    const nextBeautified = beautifyArchiveRecord(record, {
      sourceVersion:
        viewVersion === 'working' && record.editedMessages ? 'edited' : 'raw',
      userLabel: d.speakerUser,
      assistantLabel: platLabel,
      systemLabel: d.speakerSystem,
    });
    // Store beautified representation separately without mutating rawMessages,
    // editedMessages, raw_json, IDs, folders, tags, or permissions.
    onUpdateRecord({
      ...record,
      beautifiedData: nextBeautified,
    });
    setReadingMode('beautified');
    setBeautifyNotice(true);
    window.setTimeout(() => setBeautifyNotice(false), 3200);
  };

  const handleClearBeautifiedView = () => {
    if (!record.beautifiedData) return;
    const next = { ...record };
    delete next.beautifiedData;
    onUpdateRecord(next);
    setReadingMode('readable');
  };

  const buddyAccess = record.buddyAccess ?? {
    allowWholeConversation: false,
    messagePermissions: {},
  };

  const isWholeAuthorisedForTarget = useMemo(() => {
    if (targetBuddyId === '__all__') {
      return Boolean(buddyAccess.allowWholeConversation);
    }
    if (
      buddyAccess.buddyWholePermissions &&
      Object.prototype.hasOwnProperty.call(
        buddyAccess.buddyWholePermissions,
        targetBuddyId
      )
    ) {
      return Boolean(buddyAccess.buddyWholePermissions[targetBuddyId]);
    }
    return Boolean(buddyAccess.allowWholeConversation);
  }, [buddyAccess, targetBuddyId]);

  const isMessageAuthorisedForTarget = (msgId: string): boolean => {
    if (targetBuddyId === '__all__') {
      return (
        Boolean(buddyAccess.allowWholeConversation) ||
        Boolean(buddyAccess.messagePermissions[msgId])
      );
    }
    const perBuddyMsgs = buddyAccess.buddyMessagePermissions?.[targetBuddyId];
    if (
      perBuddyMsgs &&
      Object.prototype.hasOwnProperty.call(perBuddyMsgs, msgId)
    ) {
      return Boolean(perBuddyMsgs[msgId]);
    }
    if (
      buddyAccess.buddyWholePermissions &&
      Object.prototype.hasOwnProperty.call(
        buddyAccess.buddyWholePermissions,
        targetBuddyId
      )
    ) {
      return Boolean(buddyAccess.buddyWholePermissions[targetBuddyId]);
    }
    return (
      Boolean(buddyAccess.allowWholeConversation) ||
      Boolean(buddyAccess.messagePermissions[msgId])
    );
  };

  const handleCopyTranscript = async () => {
    const platLabel = platformLabels[record.sourcePlatform ?? 'other'];
    const text =
      effectiveReadingMode === 'raw'
        ? [
            `${displayTitle} (${d.platformMeta(platLabel)})`,
            '----------------------------------------',
            ...displayMessages.map((msg, idx) => {
              const metaParts = [
                msg.speakerName || msg.role,
                `#${idx + 1}`,
                formatFullDateTime(msg.timestamp, language),
                msg.modelName,
              ].filter(Boolean);
              return `${metaParts.join(' · ')}\n\n${msg.content}`;
            }),
          ].join('\n\n---\n\n')
        : [
            `${displayTitle} (${d.platformMeta(platLabel)})`,
            '----------------------------------------',
            ...activeTurns.map((turn) => {
              const metaParts = [
                turn.speakerName,
                `#${turn.turnNumber}`,
                formatFullDateTime(turn.timestamp, language),
                turn.modelName,
              ].filter(Boolean);
              return `${metaParts.join(' · ')}\n\n${turn.content}`;
            }),
          ].join('\n\n---\n\n');

    const ok = await copyTextToClipboard(text);
    if (ok) {
      setCopiedNotice(true);
      window.setTimeout(() => setCopiedNotice(false), 2000);
    }
  };

  const handleCopySingleTurn = async (turnKey: string, content: string) => {
    const ok = await copyTextToClipboard(content);
    if (ok) {
      setCopyFailedTurnKey(null);
      setCopiedTurnKey(turnKey);
      window.setTimeout(() => {
        setCopiedTurnKey((prev) => (prev === turnKey ? null : prev));
      }, 1800);
    } else {
      setCopiedTurnKey(null);
      setCopyFailedTurnKey(turnKey);
      window.setTimeout(() => {
        setCopyFailedTurnKey((prev) => (prev === turnKey ? null : prev));
      }, 2400);
    }
  };

  const handleExportRecord = (fmt: 'txt' | 'json') => {
    setExportMenuOpen(false);
    const platLabel = platformLabels[record.sourcePlatform ?? 'other'];
    const isJson = fmt === 'json';
    const content = isJson
      ? formatArchiveRecordAsJson(record)
      : formatArchiveRecordAsTxt(record, {
          userLabel: d.speakerUser,
          assistantLabel: platLabel || d.speakerAi,
          systemLabel: d.speakerSystem,
          platformLabel: platLabel,
          notesHeading: d.personalNotesHeading,
          formatDate: (ts) => formatFullDateTime(ts, language),
        });
    const mimeType = isJson
      ? 'application/json;charset=utf-8'
      : 'text/plain;charset=utf-8';
    const blob = new Blob([content], { type: mimeType });
    const filename = sanitizeExportFilename(displayTitle, fmt);
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  };

  const toggleWholeConversationAccess = () => {
    const nextVal = !isWholeAuthorisedForTarget;
    if (targetBuddyId === '__all__') {
      onUpdateRecord({
        ...record,
        buddyAccess: {
          ...buddyAccess,
          allowWholeConversation: nextVal,
          buddyWholePermissions: undefined,
          ...(nextVal
            ? {}
            : {
                messagePermissions: {},
                buddyMessagePermissions: undefined,
              }),
        },
        ...(nextVal ? {} : { readPermissions: {} }),
        updatedAt: Date.now(),
      });
      return;
    }

    onUpdateRecord({
      ...record,
      buddyAccess: {
        ...buddyAccess,
        buddyWholePermissions: {
          ...(buddyAccess.buddyWholePermissions ?? {}),
          [targetBuddyId]: nextVal,
        },
      },
      updatedAt: Date.now(),
    });
  };

  const toggleSingleMessageAccess = (msgId: string) => {
    const current = isMessageAuthorisedForTarget(msgId);
    const nextVal = !current;
    if (targetBuddyId === '__all__') {
      const nextMsgPerms = {
        ...buddyAccess.messagePermissions,
        [msgId]: nextVal,
      };
      onUpdateRecord({
        ...record,
        buddyAccess: {
          ...buddyAccess,
          messagePermissions: nextMsgPerms,
        },
        readPermissions: nextMsgPerms,
        updatedAt: Date.now(),
      });
      return;
    }

    const existingPerBuddy = buddyAccess.buddyMessagePermissions ?? {};
    onUpdateRecord({
      ...record,
      buddyAccess: {
        ...buddyAccess,
        buddyMessagePermissions: {
          ...existingPerBuddy,
          [targetBuddyId]: {
            ...(existingPerBuddy[targetBuddyId] ?? {}),
            [msgId]: nextVal,
          },
        },
      },
      updatedAt: Date.now(),
    });
  };

  const toggleSelectMsg = (msgId: string) => {
    setSelectedMsgIds((prev) =>
      prev.includes(msgId) ? prev.filter((id) => id !== msgId) : [...prev, msgId]
    );
  };

  const handleSelectAll = () => {
    setSelectedMsgIds(displayMessages.map((m) => m.id));
  };

  const handleDeselectAll = () => {
    setSelectedMsgIds([]);
    setConfirmDeleteMessages(false);
  };

  const handleCancelSelection = () => {
    setSelectionMode(false);
    setSelectedMsgIds([]);
    setConfirmDeleteMessages(false);
  };

  const handleDeleteSelectedMessages = () => {
    if (selectedMsgIds.length === 0) return;
    const baseWorking = record.editedMessages ?? record.rawMessages;
    const nextWorking = baseWorking.filter((m) => !selectedMsgIds.includes(m.id));
    const nextPermissions = { ...buddyAccess.messagePermissions };
    selectedMsgIds.forEach((id) => {
      delete nextPermissions[id];
    });

    onUpdateRecord({
      ...record,
      editedMessages: nextWorking,
      buddyAccess: {
        ...buddyAccess,
        messagePermissions: nextPermissions,
      },
      updatedAt: Date.now(),
    });

    setViewVersion('working');
    setSelectedMsgIds([]);
    setConfirmDeleteMessages(false);
    setSelectionMode(false);
  };

  const handleBatchAuthorizeSelected = (allow: boolean) => {
    if (targetBuddyId === '__all__') {
      const nextPermissions = { ...buddyAccess.messagePermissions };
      selectedMsgIds.forEach((id) => {
        nextPermissions[id] = allow;
      });
      onUpdateRecord({
        ...record,
        buddyAccess: {
          ...buddyAccess,
          messagePermissions: nextPermissions,
        },
        readPermissions: nextPermissions,
        updatedAt: Date.now(),
      });
      return;
    }

    const existingPerBuddy = buddyAccess.buddyMessagePermissions ?? {};
    const targetMap = { ...(existingPerBuddy[targetBuddyId] ?? {}) };
    selectedMsgIds.forEach((id) => {
      targetMap[id] = allow;
    });
    onUpdateRecord({
      ...record,
      buddyAccess: {
        ...buddyAccess,
        buddyMessagePermissions: {
          ...existingPerBuddy,
          [targetBuddyId]: targetMap,
        },
      },
      updatedAt: Date.now(),
    });
  };

  const authorisedMessageCount = displayMessages.filter((m) =>
    isMessageAuthorisedForTarget(m.id)
  ).length;
  // Touch unused helper imports only if needed via effective check
  void isArchiveWholeAuthorisedForBuddy;
  void isArchiveMessageAuthorisedForBuddy;
  void DEFAULT_BUDDY_ID;

  return (
    <div className="max-w-4xl mx-auto space-y-5 min-w-0">
      {/* Horizontal Toolbar (static on mobile to prevent wrapping overlap, sticky on md+) */}
      <div
        role="toolbar"
        aria-label={d.toolbarAria}
        className="md:sticky md:top-0 z-20 rounded-xl bg-white/95 dark:bg-[#232421]/95 backdrop-blur-xs border border-[#1E1F1C]/12 dark:border-white/12 px-3 py-2 shadow-xs flex flex-wrap items-center justify-between gap-2 max-w-full"
      >
        <div className="flex flex-wrap items-center gap-1 min-w-0 max-w-full">
          <button
            type="button"
            onClick={onEnterEditMode}
            className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#EFECE5] dark:hover:bg-white/10 transition-colors cursor-pointer"
          >
            <Pencil className="w-3.5 h-3.5 text-[#2F5E4E] dark:text-[#6BAF96]" />
            <span>{d.edit}</span>
          </button>

          <button
            type="button"
            onClick={() => void handleCopyTranscript()}
            className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#EFECE5] dark:hover:bg-white/10 transition-colors cursor-pointer"
          >
            {copiedNotice ? (
              <Check className="w-3.5 h-3.5 text-[#2F5E4E] dark:text-[#6BAF96]" />
            ) : (
              <Copy className="w-3.5 h-3.5 text-[#5D5B55] dark:text-[#A8A49B]" />
            )}
            <span>{copiedNotice ? d.copied : d.copy}</span>
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => setExportMenuOpen((prev) => !prev)}
              aria-expanded={exportMenuOpen}
              className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#EFECE5] dark:hover:bg-white/10 transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-[#5D5B55] dark:text-[#A8A49B]" />
              <span>{language === 'zh-TW' ? '匯出' : language === 'zh-CN' ? '导出' : language === 'ja' ? '書き出し' : language === 'ko' ? '내보내기' : 'Export'}</span>
              <ChevronDown className="w-3 h-3 text-[#6E6C66]" />
            </button>
            {exportMenuOpen && (
              <div className="absolute left-0 top-full mt-1 z-30 w-44 rounded-lg bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/15 shadow-lg py-1 text-xs">
                <button
                  type="button"
                  onClick={() => handleExportRecord('txt')}
                  className="w-full text-left px-3 py-1.5 text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#EFECE5] dark:hover:bg-white/10 cursor-pointer flex items-center justify-between gap-2"
                >
                  <span>{language === 'zh-TW' ? '可讀文字檔' : language === 'zh-CN' ? '可读文本' : language === 'ja' ? 'テキスト形式' : language === 'ko' ? '텍스트 문서' : 'Readable Text'}</span>
                  <span className="text-[10px] font-mono text-[#6E6C66] dark:text-[#9D9A93]">.txt</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleExportRecord('json')}
                  className="w-full text-left px-3 py-1.5 text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#EFECE5] dark:hover:bg-white/10 cursor-pointer flex items-center justify-between gap-2"
                >
                  <span>{language === 'zh-TW' ? '結構化資料' : language === 'zh-CN' ? '结构化数据' : language === 'ja' ? '構造化 JSON' : language === 'ko' ? '구조화 JSON' : 'Structured JSON'}</span>
                  <span className="text-[10px] font-mono text-[#6E6C66] dark:text-[#9D9A93]">.json</span>
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() =>
              onUpdateRecord({
                ...record,
                isArchived: !record.isArchived,
                archivedAt: !record.isArchived ? Date.now() : undefined,
                updatedAt: Date.now(),
              })
            }
            className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#EFECE5] dark:hover:bg-white/10 transition-colors cursor-pointer"
          >
            {record.isArchived ? (
              <ArchiveRestore className="w-3.5 h-3.5 text-[#2F5E4E] dark:text-[#6BAF96]" />
            ) : (
              <Archive className="w-3.5 h-3.5 text-[#5D5B55] dark:text-[#A8A49B]" />
            )}
            <span>{record.isArchived ? d.unarchive : d.archive}</span>
          </button>

          <button
            type="button"
            onClick={() => setConfirmDeleteRecord((prev) => !prev)}
            className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-red-500/10 hover:text-red-700 dark:hover:text-red-400 transition-colors cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>{d.delete}</span>
          </button>

          <div className="h-4 w-px bg-[#1E1F1C]/12 dark:bg-white/15 mx-1 hidden sm:block" />

          <button
            type="button"
            onClick={() => setShowNotePanel((prev) => !prev)}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
              showNotePanel
                ? 'bg-[#EBF2EF] dark:bg-[#2F5E4E]/30 text-[#2F5E4E] dark:text-[#88C7B0]'
                : 'text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#EFECE5] dark:hover:bg-white/10'
            }`}
          >
            <StickyNote className="w-3.5 h-3.5" />
            <span>{d.addNote}</span>
          </button>

          <button
            type="button"
            onClick={handleBeautifyConversation}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
              record.beautifiedData && effectiveReadingMode === 'beautified'
                ? 'bg-[#EBF2EF] dark:bg-[#22352E] border-[#2F5E4E]/35 text-[#2F5E4E] dark:text-[#88C7B0]'
                : 'bg-[#FAF9F5] dark:bg-[#1C1D1B] border-[#2F5E4E]/30 dark:border-[#6BAF96]/35 text-[#2F5E4E] dark:text-[#78C4A8] hover:bg-[#EBF2EF] dark:hover:bg-[#22352E]/60'
            }`}
          >
            <Wand2 className="w-3.5 h-3.5 shrink-0" />
            <span>{record.beautifiedData ? rx.rebeautifyBtn : rx.beautifyBtn}</span>
          </button>

          <button
            type="button"
            onClick={() => setSummaryNotice((prev) => !prev)}
            className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md text-[#6E6C66] dark:text-[#9D9A93] hover:bg-[#EFECE5] dark:hover:bg-white/10 transition-colors cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{d.summaryReserved}</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              if (selectionMode) {
                handleCancelSelection();
              } else {
                setSelectionMode(true);
                setSelectedMsgIds([]);
              }
            }}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
              selectionMode
                ? 'bg-[#2F5E4E] text-white border-[#2F5E4E]'
                : 'bg-[#FAF9F5] dark:bg-[#1C1D1B] border-[#1E1F1C]/12 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#EFECE5] dark:hover:bg-white/10'
            }`}
          >
            <CheckSquare className="w-3.5 h-3.5" />
            <span>{selectionMode ? d.exitSelection : d.selectMessages}</span>
          </button>

          <button
            type="button"
            onClick={() =>
              onUpdateRecord({
                ...record,
                isStarred: !record.isStarred,
                updatedAt: Date.now(),
              })
            }
            className={`flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium border transition-colors cursor-pointer ${
              record.isStarred
                ? 'bg-[#FAF5E8] dark:bg-[#332D1E] border-[#D8CCA8] dark:border-[#786538] text-[#7A5B26] dark:text-[#E8CC88]'
                : 'bg-white dark:bg-[#232421] border-[#1E1F1C]/12 dark:border-white/15 text-[#4F4D47] dark:text-[#C2BEB5]'
            }`}
          >
            <Star
              className={`w-3.5 h-3.5 ${
                record.isStarred ? 'fill-[#B68A45] text-[#B68A45]' : ''
              }`}
            />
            <span>{record.isStarred ? d.starred : d.star}</span>
          </button>
        </div>
      </div>

      {/* Reserved Summary Feature Notice */}
      {summaryNotice && (
        <div className="rounded-lg bg-[#EFECE5] dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 px-4 py-2.5 text-xs text-[#4F4D47] dark:text-[#C2BEB5] flex items-center justify-between gap-2">
          <span className="min-w-0 flex-1 wrap-anywhere">{d.summaryNoticeText}</span>
          <button
            type="button"
            onClick={() => setSummaryNotice(false)}
            className="text-[#2F5E4E] dark:text-[#6BAF96] font-medium shrink-0 cursor-pointer"
          >
            {d.close}
          </button>
        </div>
      )}

      {/* Beautify Confirmation Notice */}
      {beautifyNotice && (
        <div className="rounded-lg bg-[#EBF2EF] dark:bg-[#22352E] border border-[#2F5E4E]/30 px-4 py-2.5 text-xs text-[#2F5E4E] dark:text-[#9ED4BF] flex items-center justify-between gap-2">
          <span className="min-w-0 flex-1 wrap-anywhere">{rx.beautifyDoneNotice}</span>
          <button
            type="button"
            onClick={() => setBeautifyNotice(false)}
            className="font-medium shrink-0 cursor-pointer"
          >
            {d.close}
          </button>
        </div>
      )}

      {/* Delete Whole Record Confirmation */}
      {confirmDeleteRecord && (
        <div className="rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 px-4 py-3 text-xs text-red-900 dark:text-red-200 flex flex-wrap items-center justify-between gap-3">
          <span className="min-w-0 flex-1 wrap-anywhere">{d.confirmDeleteRecordText}</span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onDeleteRecord(record.id)}
              className="px-3 py-1.5 rounded bg-red-700 text-white hover:bg-red-800 cursor-pointer"
            >
              {d.confirmDeleteRecordBtn}
            </button>
            <button
              type="button"
              onClick={() => setConfirmDeleteRecord(false)}
              className="px-3 py-1.5 rounded bg-white dark:bg-[#272926] border border-red-200 dark:border-red-800 cursor-pointer"
            >
              {t.chat.cancel}
            </button>
          </div>
        </div>
      )}

      {/* Unified External Import Information & Selective Buddy Access Card */}
      <div className="rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-4 sm:p-5 space-y-4 min-w-0">
        {/* Top Metadata + Title */}
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#6E6C66] dark:text-[#9D9A93] mb-2 font-tabular">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0">
              <span>{d.platformMeta(platformLabels[record.sourcePlatform ?? 'other'])}</span>
              <span aria-hidden="true">·</span>
              <span>{d.formatMeta(resolvedTranscript.detectedFormat.toUpperCase())}</span>
              <span aria-hidden="true">·</span>
              <span className="wrap-anywhere">
                {d.importedDateMeta(
                  formatFullDateTime(record.importedAt ?? record.createdAt, language)
                )}
              </span>
              {record.sourceProject &&
                (record.sourceProject.sourceProjectName ||
                  record.sourceProject.sourceProjectId) && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="wrap-anywhere">
                      {d.sourceProjectMeta(
                        record.sourceProject.sourceProjectName ??
                          t.archive.org.unidentifiedProjectLabel(
                            record.sourceProject.sourceProjectId ?? 'unknown'
                          )
                      )}
                    </span>
                  </>
                )}
            </div>
            {record.isArchived && (
              <span className="text-[#8C6D3F] dark:text-[#DFBE78] font-medium">
                {d.archivedBadge}
              </span>
            )}
          </div>

          <h3 className="text-lg sm:text-xl font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] wrap-anywhere">
            {displayTitle}
          </h3>
        </div>

        {/* Project, Folder, Content Status & Tags Controls */}
        <div className="pt-3.5 border-t border-[#1E1F1C]/8 dark:border-white/10 space-y-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/10 dark:border-white/12 max-w-full min-w-0">
              <FolderKanban className="w-3.5 h-3.5 text-[#2F5E4E] dark:text-[#78C4A8] shrink-0" />
              <select
                value={record.projectId ?? ''}
                onChange={(e) => handleAssignProject(e.target.value)}
                aria-label={t.archive.org.assignProjectAria}
                className="bg-transparent text-xs text-[#1E1F1C] dark:text-[#ECEAE4] focus:outline-none max-w-full min-w-0 cursor-pointer"
              >
                <option value="">{t.archive.org.noProjectOption}</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/10 dark:border-white/12 max-w-full min-w-0">
              <Folder className="w-3.5 h-3.5 text-[#4C6473] dark:text-[#7DA4B8] shrink-0" />
              <select
                value={record.folderId ?? ''}
                onChange={(e) => handleAssignFolder(e.target.value)}
                aria-label={t.archive.org.assignFolderAria}
                className="bg-transparent text-xs text-[#1E1F1C] dark:text-[#ECEAE4] focus:outline-none max-w-full min-w-0 cursor-pointer"
              >
                <option value="">{t.archive.org.noFolderOption}</option>
                {availableFolders.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/10 dark:border-white/12 max-w-full min-w-0">
              <span className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93] shrink-0">
                {t.buddyContext.contentStatusLabel}
              </span>
              <select
                value={record.contentStatus ?? 'current'}
                onChange={(e) =>
                  onUpdateRecord({
                    ...record,
                    contentStatus: e.target.value as ContentStatus,
                    contentStatusUpdatedAt: Date.now(),
                    updatedAt: Date.now(),
                  })
                }
                aria-label={t.buddyContext.contentStatusLabel}
                className="bg-transparent text-xs text-[#1E1F1C] dark:text-[#ECEAE4] focus:outline-none max-w-full min-w-0 cursor-pointer"
              >
                {(
                  [
                    'current',
                    'outdated',
                    'incorrect',
                    'needs_review',
                    'unverified',
                  ] as ContentStatus[]
                ).map((st) => (
                  <option key={st} value={st}>
                    {t.buddyContext.contentStatuses[st]}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {/* Multi-Tag Chips & Quick Inline Tag Adder */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 text-[11px] text-[#6E6C66] dark:text-[#9D9A93] mr-0.5">
              <Tag className="w-3 h-3" />
              <span>{t.archive.org.assignTagsLabel}</span>
            </span>

            {assignedTags.map((tg) => (
              <span
                key={tg.id}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#EBF2EF] dark:bg-[#22352E] border border-[#2F5E4E]/25 text-[#2F5E4E] dark:text-[#88C7B0] text-[11px] font-medium max-w-full"
              >
                <span className="wrap-anywhere">#{tg.name}</span>
                <button
                  type="button"
                  onClick={() => handleToggleTagOnRecord(tg.id)}
                  aria-label={`${t.archive.org.deleteBtn} #${tg.name}`}
                  className="hover:text-red-700 dark:hover:text-red-400 cursor-pointer shrink-0"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}

            {unassignedTags.length > 0 && (
              <select
                value=""
                onChange={(e) => {
                  if (e.target.value) handleToggleTagOnRecord(e.target.value);
                }}
                aria-label={t.archive.org.assignTagsLabel}
                className="px-2 py-1 text-[11px] rounded-md bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/10 dark:border-white/12 text-[#5D5B55] dark:text-[#C2BEB5] cursor-pointer max-w-full"
              >
                <option value="">+ {t.archive.org.tagsTab}</option>
                {unassignedTags.map((tg) => (
                  <option key={tg.id} value={tg.id}>
                    #{tg.name}
                  </option>
                ))}
              </select>
            )}

            <form
              onSubmit={handleInlineAddTag}
              className="inline-flex items-center gap-1 max-w-full"
            >
              <input
                type="text"
                value={inlineTagInput}
                onChange={(e) => setInlineTagInput(e.target.value)}
                placeholder={t.archive.org.addInlineTagPlaceholder}
                className="w-32 sm:w-36 px-2 py-1 text-[11px] rounded-md bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4] focus:outline-none focus:border-[#2F5E4E]"
              />
              {inlineTagInput.trim() && (
                <button
                  type="submit"
                  className="inline-flex items-center gap-0.5 px-2 py-1 text-[11px] rounded-md bg-[#2F5E4E] text-white cursor-pointer shrink-0"
                >
                  <Plus className="w-3 h-3" />
                  <span>{t.archive.org.addTagBtn}</span>
                </button>
              )}
            </form>
          </div>
        </div>

        {/* Original vs Edited Version Switcher */}
        {hasEditedVersion && (
          <div className="pt-3.5 border-t border-[#1E1F1C]/8 dark:border-white/10 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#EFECE5] dark:bg-[#171816]">
              <button
                type="button"
                onClick={() => setViewVersion('working')}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  viewVersion === 'working'
                    ? 'bg-white dark:bg-[#2A2C29] text-[#1E1F1C] dark:text-[#ECEAE4] shadow-xs'
                    : 'text-[#5D5B55] dark:text-[#9D9A93]'
                }`}
              >
                {d.workingVersionTab(record.editedMessages?.length ?? 0)}
              </button>
              <button
                type="button"
                onClick={() => setViewVersion('original')}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  viewVersion === 'original'
                    ? 'bg-white dark:bg-[#2A2C29] text-[#1E1F1C] dark:text-[#ECEAE4] shadow-xs'
                    : 'text-[#5D5B55] dark:text-[#9D9A93]'
                }`}
              >
                {d.originalVersionTab(record.rawMessages.length)}
              </button>
            </div>
            <span className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93]">
              {d.originalReadOnlyNote}
            </span>
          </div>
        )}

        {/* Compact Collapsible Selective Buddy Access Dropdown */}
        <div className="pt-3 border-t border-[#1E1F1C]/8 dark:border-white/10">
          <button
            type="button"
            onClick={() => setBuddyPermsOpen((prev) => !prev)}
            aria-expanded={buddyPermsOpen}
            className="w-full flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/10 dark:border-white/12 hover:bg-[#F1EEE7] dark:hover:bg-[#1E201D] transition-colors cursor-pointer text-left"
          >
            <span className="flex items-center gap-2 min-w-0">
              <Shield
                className={`w-3.5 h-3.5 shrink-0 ${
                  isWholeAuthorisedForTarget || authorisedMessageCount > 0
                    ? 'text-[#2F5E4E] dark:text-[#78C4A8]'
                    : 'text-[#6E6C66] dark:text-[#9D9A93]'
                }`}
              />
              <span className="text-xs font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] wrap-anywhere">
                {d.buddyAccessHeading}
              </span>
            </span>

            <span className="flex items-center gap-2 shrink-0 text-[11px] font-tabular">
              <span
                className={`px-2 py-0.5 rounded-md font-medium ${
                  isWholeAuthorisedForTarget || authorisedMessageCount > 0
                    ? 'bg-[#EBF2EF] dark:bg-[#22352E] text-[#2F5E4E] dark:text-[#88C7B0]'
                    : 'bg-[#EFECE5] dark:bg-[#232421] text-[#5D5B55] dark:text-[#A8A49B]'
                }`}
              >
                {authorisedMessageCount} / {displayMessages.length}
              </span>
              <ChevronDown
                className={`w-3.5 h-3.5 text-[#6E6C66] dark:text-[#9D9A93] transition-transform ${
                  buddyPermsOpen ? 'rotate-180' : ''
                }`}
              />
            </span>
          </button>

          {buddyPermsOpen && (
            <div className="mt-2 p-3 rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/10 dark:border-white/12 space-y-2.5">
              <p className="text-xs text-[#6E6C66] dark:text-[#9D9A93] leading-relaxed wrap-anywhere">
                {d.buddyAccessDesc}
              </p>

              <div className="flex flex-wrap items-center gap-2 max-w-full">
                <label className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/12 text-xs max-w-full min-w-0">
                  <span className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93] shrink-0">
                    {t.buddyContext.permissions.targetBuddyLabel}
                  </span>
                  <select
                    value={targetBuddyId}
                    onChange={(e) => setTargetBuddyId(e.target.value)}
                    aria-label={t.buddyContext.permissions.targetBuddyLabel}
                    className="bg-transparent text-xs text-[#1E1F1C] dark:text-[#ECEAE4] focus:outline-none max-w-[170px] min-w-0 cursor-pointer"
                  >
                    <option value="__all__">
                      {t.buddyContext.permissions.allBuddiesOption}
                    </option>
                    <option value={DEFAULT_BUDDY_ID}>
                      {t.buddyContext.permissions.defaultBuddyOption}
                    </option>
                    {aiConnections.map((conn) => (
                      <option key={conn.id} value={conn.id}>
                        {conn.displayName}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/12 text-xs font-medium text-[#1E1F1C] dark:text-[#ECEAE4] cursor-pointer max-w-full">
                  <input
                    type="checkbox"
                    checked={isWholeAuthorisedForTarget}
                    onChange={toggleWholeConversationAccess}
                    className="w-4 h-4 accent-[#2F5E4E] cursor-pointer shrink-0"
                  />
                  <span className="wrap-anywhere">{d.allowWholeConversation}</span>
                </label>
              </div>

              <div className="text-[11.5px] text-[#5D5B55] dark:text-[#A8A49B] font-tabular wrap-anywhere">
                {d.buddyAccessStatus(authorisedMessageCount, displayMessages.length)}
                {!isWholeAuthorisedForTarget && d.buddyAccessHint}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Personal Notes (Stored Separately from Original Transcript) */}
      {showNotePanel && (
        <div className="rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2 mb-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
              <StickyNote className="w-4 h-4 text-[#8C6D3F]" />
              <span>{d.personalNotesHeading}</span>
            </div>
          </div>
          <textarea
            rows={3}
            value={record.userNotes ?? ''}
            onChange={(e) =>
              onUpdateRecord({
                ...record,
                userNotes: e.target.value,
                updatedAt: Date.now(),
              })
            }
            placeholder={d.personalNotesPlaceholder}
            className="w-full rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/10 dark:border-white/12 px-3 py-2 text-xs leading-relaxed text-[#1E1F1C] dark:text-[#ECEAE4] focus:outline-none focus:border-[#2F5E4E]"
          />
        </div>
      )}

      {/* Individual Message Selection Mode Bar */}
      {selectionMode && (
        <div className="md:sticky md:top-[56px] z-10 rounded-xl bg-[#EBF2EF] dark:bg-[#22352E] border border-[#2F5E4E]/30 px-4 py-3 space-y-2.5 max-w-full">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] font-tabular">
              {d.selectionModeStatus(selectedMsgIds.length)}
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={handleSelectAll}
                className="px-2.5 py-1 text-xs rounded bg-white dark:bg-[#1C1D1B] border border-[#1E1F1C]/12 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4] cursor-pointer"
              >
                {d.selectAll}
              </button>
              <button
                type="button"
                onClick={handleDeselectAll}
                className="px-2.5 py-1 text-xs rounded bg-white dark:bg-[#1C1D1B] border border-[#1E1F1C]/12 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4] cursor-pointer"
              >
                {d.deselectAll}
              </button>
              <button
                type="button"
                disabled={selectedMsgIds.length === 0}
                onClick={() => handleBatchAuthorizeSelected(true)}
                className="px-2.5 py-1 text-xs rounded bg-[#2F5E4E] text-white disabled:opacity-40 cursor-pointer"
              >
                {d.authoriseSelected}
              </button>
              <button
                type="button"
                disabled={selectedMsgIds.length === 0}
                onClick={() => handleBatchAuthorizeSelected(false)}
                className="px-2.5 py-1 text-xs rounded bg-white dark:bg-[#1C1D1B] border border-[#1E1F1C]/12 dark:border-white/15 text-[#4F4D47] dark:text-[#C2BEB5] disabled:opacity-40 cursor-pointer"
              >
                {d.revokeSelected}
              </button>
              <button
                type="button"
                disabled={selectedMsgIds.length === 0}
                onClick={() => setConfirmDeleteMessages(true)}
                className="px-2.5 py-1 text-xs rounded bg-red-700 text-white disabled:opacity-40 cursor-pointer"
              >
                {d.deleteSelected}
              </button>
              <button
                type="button"
                onClick={handleCancelSelection}
                className="px-2.5 py-1 text-xs text-[#4F4D47] dark:text-[#C2BEB5] hover:text-[#1E1F1C] dark:hover:text-white cursor-pointer"
              >
                {d.cancelSelection}
              </button>
            </div>
          </div>

          {confirmDeleteMessages && selectedMsgIds.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#2F5E4E]/20 text-xs text-red-900 dark:text-red-200">
              <span>{d.confirmDeleteMsgsText(selectedMsgIds.length)}</span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleDeleteSelectedMessages}
                  className="px-2.5 py-1 rounded bg-red-700 text-white cursor-pointer"
                >
                  {d.confirmDeleteMsgsBtn}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteMessages(false)}
                  className="px-2.5 py-1 rounded bg-white dark:bg-[#1C1D1B] border border-[#1E1F1C]/15 cursor-pointer"
                >
                  {t.chat.cancel}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Conversation Transcript */}
      <div
        ref={transcriptContainerRef}
        className="rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-4 sm:p-5 space-y-4 min-w-0 max-w-full"
      >
        <div className="flex flex-wrap items-center justify-between gap-2.5 pb-3 border-b border-[#1E1F1C]/8 dark:border-white/10 min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] min-w-0">
            <FileText className="w-4 h-4 text-[#6E6C66] dark:text-[#9D9A93] shrink-0" />
            <span className="wrap-anywhere">
              {viewVersion === 'original'
                ? d.transcriptOriginalTitle
                : d.transcriptWorkingTitle}
            </span>
            <span className="text-[11px] font-normal text-[#6E6C66] dark:text-[#9D9A93] font-tabular">
              {d.totalMessagesCount(
                effectiveReadingMode === 'raw'
                  ? displayMessages.length
                  : activeTurns.length
              )}
            </span>
          </div>

          {/* Reading Mode Toggle: Beautified / Original / Raw Source */}
          <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#EFECE5] dark:bg-[#171816] max-w-full">
            {record.beautifiedData && (
              <button
                type="button"
                onClick={() => setReadingMode('beautified')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11.5px] font-medium rounded-md transition-colors cursor-pointer ${
                  effectiveReadingMode === 'beautified'
                    ? 'bg-white dark:bg-[#2A2C29] text-[#2F5E4E] dark:text-[#88C7B0] shadow-xs'
                    : 'text-[#5D5B55] dark:text-[#9D9A93] hover:text-[#1E1F1C] dark:hover:text-white'
                }`}
              >
                <Wand2 className="w-3 h-3 shrink-0" />
                <span>{rx.beautifiedTab}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setReadingMode('readable')}
              className={`px-2.5 py-1 text-[11.5px] font-medium rounded-md transition-colors cursor-pointer ${
                effectiveReadingMode === 'readable'
                  ? 'bg-white dark:bg-[#2A2C29] text-[#1E1F1C] dark:text-[#ECEAE4] shadow-xs'
                  : 'text-[#5D5B55] dark:text-[#9D9A93] hover:text-[#1E1F1C] dark:hover:text-white'
              }`}
            >
              {rx.readableTab}
            </button>
            <button
              type="button"
              onClick={() => setReadingMode('raw')}
              className={`px-2.5 py-1 text-[11.5px] font-medium rounded-md transition-colors cursor-pointer ${
                effectiveReadingMode === 'raw'
                  ? 'bg-white dark:bg-[#2A2C29] text-[#1E1F1C] dark:text-[#ECEAE4] shadow-xs'
                  : 'text-[#5D5B55] dark:text-[#9D9A93] hover:text-[#1E1F1C] dark:hover:text-white'
              }`}
            >
              {rx.rawTab}
            </button>
          </div>
        </div>

        {/* In-Conversation Search & Highlight Bar */}
        <div className="flex flex-wrap items-center gap-2 rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/10 dark:border-white/12 px-2.5 py-2 min-w-0 max-w-full">
          <div className="flex items-center gap-2 flex-1 min-w-[160px]">
            <Search className="w-3.5 h-3.5 text-[#6E6C66] dark:text-[#9D9A93] shrink-0" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleStepMatch(e.shiftKey ? 'prev' : 'next');
                } else if (e.key === 'Escape') {
                  setSearchQuery('');
                }
              }}
              placeholder={rx.searchPlaceholder}
              aria-label={rx.searchAria}
              className="w-full min-w-0 bg-transparent text-xs text-[#1E1F1C] dark:text-[#ECEAE4] placeholder:text-[#8C8981] dark:placeholder:text-[#7D7A73] focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {effectiveSearchQuery && (
              <span
                data-testid="archive-search-counter"
                className={`px-2 py-0.5 rounded text-[11px] font-tabular font-medium ${
                  domMatchCount > 0
                    ? 'bg-amber-200/80 dark:bg-amber-500/25 text-[#1E1F1C] dark:text-amber-200'
                    : 'bg-[#EFECE5] dark:bg-[#232421] text-[#6E6C66] dark:text-[#9D9A93]'
                }`}
              >
                {domMatchCount > 0
                  ? `${activeMatchIndex + 1} / ${domMatchCount}`
                  : rx.noMatches}
              </span>
            )}
            <button
              type="button"
              disabled={domMatchCount <= 0}
              onClick={() => handleStepMatch('prev')}
              aria-label={rx.prevMatch}
              title={rx.prevMatch}
              className="p-1.5 rounded-md border border-[#1E1F1C]/10 dark:border-white/12 bg-white dark:bg-[#232421] text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#EFECE5] dark:hover:bg-white/10 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
            >
              <ChevronUp className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={domMatchCount <= 0}
              onClick={() => handleStepMatch('next')}
              aria-label={rx.nextMatch}
              title={rx.nextMatch}
              className="p-1.5 rounded-md border border-[#1E1F1C]/10 dark:border-white/12 bg-white dark:bg-[#232421] text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#EFECE5] dark:hover:bg-white/10 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
            >
              <ChevronDown className="w-3.5 h-3.5" />
            </button>
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label={rx.clearSearch}
                title={rx.clearSearch}
                className="p-1.5 rounded-md border border-[#1E1F1C]/10 dark:border-white/12 bg-white dark:bg-[#232421] text-[#5D5B55] dark:text-[#A8A49B] hover:text-[#1E1F1C] dark:hover:text-white hover:bg-[#EFECE5] dark:hover:bg-white/10 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Beautification Provenance & Confidence Banner */}
        {effectiveReadingMode === 'beautified' && record.beautifiedData && (
          <div
            className={`rounded-lg border px-3.5 py-2.5 text-xs flex flex-wrap items-start justify-between gap-2.5 min-w-0 ${
              record.beautifiedData.provenance === 'structured_source'
                ? 'bg-[#EBF2EF]/75 dark:bg-[#1E2E28] border-[#2F5E4E]/25 text-[#22463A] dark:text-[#A9D7C5]'
                : 'bg-[#FAF4E8] dark:bg-[#2B251B] border-[#C9A66B]/35 text-[#664A1E] dark:text-[#E8CC95]'
            }`}
          >
            <div className="flex items-start gap-2 min-w-0 flex-1">
              {record.beautifiedData.provenance === 'structured_source' ? (
                <Check className="w-4 h-4 shrink-0 mt-0.5 text-[#2F5E4E] dark:text-[#78C4A8]" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#9C6F25] dark:text-[#E4B865]" />
              )}
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-semibold">
                  <span>
                    {record.beautifiedData.provenance === 'structured_source'
                      ? rx.structuredTitle
                      : rx.plaintextTitle}
                  </span>
                  <span className="text-[10.5px] font-normal opacity-80">
                    {rx.localOnlyBadge}
                  </span>
                  {record.beautifiedData.hasUncertainFormatting && (
                    <span className="text-[10.5px] font-medium underline underline-offset-2">
                      {rx.uncertainBadge}
                    </span>
                  )}
                </div>
                <p className="text-[11.5px] leading-relaxed opacity-90 wrap-anywhere">
                  {record.beautifiedData.provenance === 'structured_source'
                    ? rx.structuredDesc
                    : rx.plaintextDesc}
                </p>
                {(() => {
                  const st = record.beautifiedData.stats;
                  const summary = rx.statsSummary(
                    st.headingsCount,
                    st.listsCount,
                    st.quotesCount,
                    st.tablesCount ?? 0,
                    st.codeBlocksCount,
                    st.ambiguousParagraphsPreserved,
                    st.ambiguousTablesPreserved ?? 0
                  );
                  return summary ? (
                    <div className="text-[11px] font-tabular opacity-85 wrap-anywhere">
                      {summary}
                    </div>
                  ) : null;
                })()}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setReadingMode('raw')}
                className="px-2 py-1 rounded text-[11px] font-medium bg-white/85 dark:bg-[#171816]/80 border border-current/20 hover:opacity-85 cursor-pointer"
              >
                {rx.inspectRawBtn}
              </button>
              <button
                type="button"
                onClick={handleBeautifyConversation}
                className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium bg-white/85 dark:bg-[#171816]/80 border border-current/20 hover:opacity-85 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>{rx.rebeautifyBtn}</span>
              </button>
              <button
                type="button"
                onClick={handleClearBeautifiedView}
                className="px-2 py-1 rounded text-[11px] opacity-80 hover:opacity-100 underline underline-offset-2 cursor-pointer"
              >
                {rx.clearBeautifyBtn}
              </button>
            </div>
          </div>
        )}

        {effectiveReadingMode === 'raw' && (
          <div className="rounded-lg bg-[#F5F3EE] dark:bg-[#171816] border border-[#1E1F1C]/10 dark:border-white/10 px-3.5 py-2 text-[11.5px] text-[#5D5B55] dark:text-[#A8A49B] wrap-anywhere">
            {rx.rawNotice}
          </div>
        )}

        {(() => {
          // Fresh counter per render pass so <mark data-search-match-index> is strictly 0..N-1
          const renderMatchCounter = { current: 0 };

          if (effectiveReadingMode === 'raw') {
            if (displayMessages.length === 0) {
              return (
                <p className="text-xs text-[#6E6C66] dark:text-[#9D9A93] py-6 text-center">
                  {d.noWorkingMessages}
                </p>
              );
            }
            return (
              <div className="space-y-3.5">
                {displayMessages.map((msg, idx) => {
                  const isUserMsg = msg.role === 'user';
                  const isCopied = copiedTurnKey === `raw_${msg.id}`;
                  const isCopyFailed = copyFailedTurnKey === `raw_${msg.id}`;
                  return (
                    <article
                      key={`raw_${msg.id}`}
                      className={`rounded-xl p-3.5 sm:p-4 border min-w-0 max-w-full ${
                        isUserMsg
                          ? 'bg-[#F4F8F6] dark:bg-[#1C2320] border-[#2F5E4E]/20 dark:border-[#6BAF96]/20'
                          : 'bg-[#FAF9F5] dark:bg-[#181917] border-[#1E1F1C]/10 dark:border-white/10'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 mb-2.5 border-b border-[#1E1F1C]/8 dark:border-white/8 text-[11px] text-[#6E6C66] dark:text-[#9D9A93]">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0">
                          <span className="font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] wrap-anywhere">
                            {msg.speakerName || msg.role}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-tabular">#{idx + 1}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-tabular">
                            {formatFullDateTime(msg.timestamp, language)}
                          </span>
                          {msg.modelName && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono text-[10.5px] break-all">
                                {msg.modelName}
                              </span>
                            </>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleCopySingleTurn(`raw_${msg.id}`, msg.content)}
                          aria-label={d.copy}
                          title={isCopied ? d.copied : isCopyFailed ? rx.copyFailed : d.copy}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] text-[#5D5B55] dark:text-[#A8A49B] hover:text-[#1E1F1C] dark:hover:text-white hover:bg-[#EFECE5] dark:hover:bg-white/10 transition-colors cursor-pointer"
                        >
                          {isCopied ? (
                            <Check className="w-3 h-3 text-[#2F5E4E] dark:text-[#78C4A8]" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                          <span>{isCopied ? d.copied : d.copy}</span>
                        </button>
                      </div>
                      <div className="text-[12.5px] leading-relaxed font-mono text-[#2C2D2A] dark:text-[#DDD9D0] min-w-0 max-w-full">
                        <HighlightedPlainText
                          text={msg.content}
                          highlightQuery={effectiveSearchQuery}
                          activeMatchGlobalIndex={activeMatchIndex}
                          matchCounterRef={renderMatchCounter}
                        />
                      </div>
                    </article>
                  );
                })}
              </div>
            );
          }

          if (activeTurns.length === 0) {
            return (
              <p className="text-xs text-[#6E6C66] dark:text-[#9D9A93] py-6 text-center">
                {d.noWorkingMessages}
              </p>
            );
          }

          return (
            <div className="space-y-3.5">
              {activeTurns.map((turn) => {
                const isChecked = selectedMsgIds.includes(turn.sourceMessageId);
                const isMsgAuthorised = isMessageAuthorisedForTarget(turn.sourceMessageId);
                const isUserTurn = turn.role === 'user';
                const isCopied = copiedTurnKey === turn.key;
                const isCopyFailed = copyFailedTurnKey === turn.key;

                return (
                  <article
                    key={turn.key}
                    className={`flex items-start gap-3 rounded-xl p-3.5 sm:p-4 border transition-colors min-w-0 max-w-full ${
                      isChecked
                        ? 'bg-[#EBF2EF]/75 dark:bg-[#22352E]/60 border-[#2F5E4E]'
                        : isUserTurn
                          ? 'bg-[#F4F8F6] dark:bg-[#1C2320] border-[#2F5E4E]/20 dark:border-[#6BAF96]/20'
                          : 'bg-[#FAF9F5] dark:bg-[#181917] border-[#1E1F1C]/10 dark:border-white/10'
                    }`}
                  >
                    {selectionMode && turn.isPrimaryTurnForSource && (
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => toggleSelectMsg(turn.sourceMessageId)}
                        aria-label={d.selectMsgAria(turn.sourceMessageId)}
                        className="mt-1 w-4 h-4 accent-[#2F5E4E] cursor-pointer shrink-0"
                      />
                    )}

                    <div className="flex-1 min-w-0">
                      {/* Document Header Row */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 mb-2.5 border-b border-[#1E1F1C]/8 dark:border-white/8 text-[11px] text-[#6E6C66] dark:text-[#9D9A93]">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0">
                          <span
                            className={`inline-flex items-center gap-1.5 font-semibold wrap-anywhere ${
                              isUserTurn
                                ? 'text-[#2F5E4E] dark:text-[#78C4A8]'
                                : 'text-[#1E1F1C] dark:text-[#ECEAE4]'
                            }`}
                          >
                            {isUserTurn ? (
                              <User className="w-3.5 h-3.5 shrink-0" />
                            ) : (
                              <Bot className="w-3.5 h-3.5 shrink-0 text-[#4C6473] dark:text-[#8FB4C7]" />
                            )}
                            <span>{turn.speakerName}</span>
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-tabular">#{turn.turnNumber}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-tabular">
                            {formatFullDateTime(turn.timestamp, language)}
                          </span>
                          {turn.modelName && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono text-[10.5px] text-[#4C6473] dark:text-[#99B8C9] break-all">
                                {turn.modelName}
                              </span>
                            </>
                          )}
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => void handleCopySingleTurn(turn.key, turn.content)}
                            aria-label={d.copy}
                            title={isCopied ? d.copied : isCopyFailed ? rx.copyFailed : d.copy}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] text-[#5D5B55] dark:text-[#A8A49B] hover:text-[#1E1F1C] dark:hover:text-white hover:bg-[#EFECE5] dark:hover:bg-white/10 transition-colors cursor-pointer"
                          >
                            {isCopied ? (
                              <Check className="w-3 h-3 text-[#2F5E4E] dark:text-[#78C4A8]" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                            <span>{isCopied ? d.copied : d.copy}</span>
                          </button>

                          {turn.isPrimaryTurnForSource && (
                            <button
                              type="button"
                              disabled={isWholeAuthorisedForTarget}
                              onClick={() => toggleSingleMessageAccess(turn.sourceMessageId)}
                              title={
                                isWholeAuthorisedForTarget
                                  ? d.msgWholeAuthorisedTitle
                                  : isMsgAuthorised
                                    ? d.msgRevokeTitle
                                    : d.msgAuthoriseTitle
                              }
                              className={`flex items-center gap-1 px-2 py-1 rounded text-[11px] transition-colors cursor-pointer disabled:cursor-default max-w-full ${
                                isMsgAuthorised
                                  ? 'text-[#2F5E4E] dark:text-[#78C4A8] bg-[#EBF2EF] dark:bg-[#22352E]'
                                  : 'text-[#7A7770] dark:text-[#9D9A93] hover:bg-[#EFECE5] dark:hover:bg-white/10'
                              }`}
                            >
                              {isMsgAuthorised ? (
                                <Shield className="w-3 h-3 shrink-0" />
                              ) : (
                                <ShieldOff className="w-3 h-3 shrink-0" />
                              )}
                              <span className="wrap-anywhere">
                                {isMsgAuthorised ? d.msgAuthorised : d.msgUnauthorised}
                              </span>
                            </button>
                          )}
                        </div>
                      </div>

                      <ReadableMessageBody
                        content={turn.content}
                        highlightQuery={effectiveSearchQuery}
                        activeMatchGlobalIndex={activeMatchIndex}
                        matchCounterRef={renderMatchCounter}
                      />

                      {turn.isPrimaryTurnForSource && onSaveAnnotation && onDeleteAnnotation && (
                        <MessageAnnotationsBlock
                          targetKind="archive_message"
                          containerId={record.id}
                          messageId={turn.sourceMessageId}
                          parentMessageAuthorised={isMsgAuthorised}
                          annotations={messageAnnotations}
                          aiConnections={aiConnections}
                          onSaveAnnotation={onSaveAnnotation}
                          onDeleteAnnotation={onDeleteAnnotation}
                        />
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          );
        })()}
      </div>
    </div>
  );
};
