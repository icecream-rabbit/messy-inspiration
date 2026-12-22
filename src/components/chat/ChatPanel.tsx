import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArchiveRestore,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Eraser,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  Image as ImageIcon,
  Loader2,
  MessageSquarePlus,
  MoreHorizontal,
  PanelRightClose,
  Paperclip,
  Pencil,
  Plus,
  RotateCw,
  Search,
  Send,
  Shield,
  ShieldOff,
  SlidersHorizontal,
  Square,
  Star,
  Tag,
  Trash2,
  WifiOff,
  X,
} from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext';
import {
  AiConnectionProfile,
  AiModelErrorCategory,
  ArchiveRecord,
  BuddyContextSourceType,
  BuddyRequestProgress,
  CanvasItem,
  ChatAttachment,
  ChatFolder,
  ChatMessage,
  ChatTag,
  ChatThread,
  CreativeCanvasDoc,
  MessageAnnotation,
  ResearchRecord,
} from '../../types/models';
import {
  DEFAULT_BUDDY_ID,
  getAuthorisedWorkspaceCounts,
  isResourceAuthorisedForBuddy,
} from '../../services/buddyContextService';
import { filterChatThreads } from '../../utils/chatFilter';
import { copyTextToClipboard } from '../../utils/clipboard';
import { formatFileSize, formatRelativeOrDate } from '../../utils/formatters';
import { MessageAnnotationsBlock } from '../shared/MessageAnnotationsBlock';
import { ReadableMessageBody } from '../shared/ReadableMessageBody';

const THREAD_LIST_PAGE_SIZE = 30;

interface ChatPanelProps {
  threads: ChatThread[];
  folders: ChatFolder[];
  tags: ChatTag[];
  activeThreadId: string;
  onSelectThread: (id: string) => void;
  onCreateThread: () => void;
  onRenameThread: (id: string, newTitle: string) => void;
  onToggleStarThread: (id: string) => void;
  onMoveThreadToFolder: (id: string, folderId: string | null) => void;
  onToggleThreadTag: (id: string, tagId: string) => void;
  onCreateFolder: (name: string) => ChatFolder | null;
  onRenameFolder: (id: string, name: string) => void;
  onDeleteFolder: (id: string, moveToFolderId: string | null) => void;
  onCreateTag: (name: string) => ChatTag | null;
  onRenameTag: (id: string, name: string) => void;
  onDeleteTag: (id: string) => void;
  onToggleArchiveThread: (id: string, archive: boolean) => void;
  onDeleteThread: (id: string) => void;
  onSendMessage: (
    threadId: string,
    text: string,
    attachments: ChatAttachment[]
  ) => void;
  onClearThreadMessages: (threadId: string) => void;
  onRetryOfflineMessage?: (threadId: string, messageId: string) => void;
  onCancelRequest?: (threadId: string) => void;
  activeRequestProgress?: BuddyRequestProgress;
  isSending?: boolean;
  connectionMode: 'mock' | 'connected';
  connectedModelLabel?: string;
  isOnline?: boolean;
  isLocalBuddyModel?: boolean;
  authorisedArchiveSummary: {
    authorisedRecordCount: number;
    authorisedMessageCount: number;
  };
  canvasItems?: CanvasItem[];
  creativeCanvases?: CreativeCanvasDoc[];
  archiveRecords?: ArchiveRecord[];
  researchRecords?: ResearchRecord[];
  messageAnnotations?: MessageAnnotation[];
  aiConnections?: AiConnectionProfile[];
  activeBuddyId?: string;
  onSaveAnnotation?: (ann: MessageAnnotation) => void;
  onDeleteAnnotation?: (id: string) => void;
  onToggleThreadBuddyAccess?: (threadId: string, allow: boolean) => void;
  prefillPrompt?: string;
  onConsumePrefill?: () => void;
  /** True when rendered inside the collapsible right-hand column or drawer */
  isSidebarMode?: boolean;
  onCollapseSidebar?: () => void;
}

const AttachmentThumb: React.FC<{ attachment: ChatAttachment }> = ({
  attachment,
}) => {
  const { language } = useI18n();
  const url = useMemo(() => {
    if (!attachment.blob) return null;
    return URL.createObjectURL(attachment.blob);
  }, [attachment.blob]);

  useEffect(() => {
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [url]);

  if (attachment.kind === 'image' && url) {
    return (
      <div className="rounded-lg overflow-hidden border border-[#1E1F1C]/12 dark:border-white/15 bg-white dark:bg-[#232421] max-w-full sm:max-w-[200px]">
        <img
          src={url}
          alt={attachment.name}
          referrerPolicy="no-referrer"
          className="max-h-36 w-full object-cover"
        />
        <div className="px-2 py-1 text-[11px] text-[#5D5B55] dark:text-[#A8A49B] wrap-anywhere">
          {attachment.name}
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg border border-[#1E1F1C]/12 dark:border-white/15 bg-white dark:bg-[#232421] text-xs text-[#2A2B27] dark:text-[#ECEAE4] max-w-full sm:max-w-[220px] min-w-0">
      <FileText className="w-3.5 h-3.5 text-[#2F5E4E] dark:text-[#6BAF96] shrink-0" />
      <span className="truncate min-w-0 flex-1">{attachment.name}</span>
      <span className="text-[10px] text-[#7A7770] dark:text-[#9D9A93] shrink-0 font-tabular">
        {formatFileSize(attachment.size, language)}
      </span>
    </div>
  );
};

export const ChatPanel: React.FC<ChatPanelProps> = ({
  threads,
  folders,
  tags,
  activeThreadId,
  onSelectThread,
  onCreateThread,
  onRenameThread,
  onToggleStarThread,
  onMoveThreadToFolder,
  onToggleThreadTag,
  onCreateFolder,
  onRenameFolder,
  onDeleteFolder,
  onCreateTag,
  onRenameTag,
  onDeleteTag,
  onToggleArchiveThread,
  onDeleteThread,
  onSendMessage,
  onClearThreadMessages,
  onRetryOfflineMessage,
  onCancelRequest,
  activeRequestProgress,
  isSending = false,
  connectionMode,
  connectedModelLabel,
  isOnline = true,
  isLocalBuddyModel = false,
  authorisedArchiveSummary,
  canvasItems,
  creativeCanvases,
  archiveRecords,
  researchRecords,
  messageAnnotations = [],
  aiConnections = [],
  activeBuddyId = DEFAULT_BUDDY_ID,
  onSaveAnnotation,
  onDeleteAnnotation,
  onToggleThreadBuddyAccess,
  prefillPrompt,
  onConsumePrefill,
  isSidebarMode = false,
  onCollapseSidebar,
}) => {
  const { language, t } = useI18n();
  const org = t.chat.org;
  const [expandedSourcesByMsg, setExpandedSourcesByMsg] = useState<
    Record<string, boolean>
  >({});
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [copyFailedMsgId, setCopyFailedMsgId] = useState<string | null>(null);

  const [elapsedSecs, setElapsedSecs] = useState(0);

  useEffect(() => {
    if (!isSending) {
      setElapsedSecs(0);
      return;
    }
    const startMs = activeRequestProgress?.startedAt ?? Date.now();
    const tick = () => {
      setElapsedSecs(Math.max(0, Math.floor((Date.now() - startMs) / 1000)));
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [isSending, activeRequestProgress?.startedAt]);

  const buddyUiCopy = useMemo(() => {
    const map: Record<
      typeof language,
      {
        copy: string;
        copied: string;
        copyFailed: string;
        copyAria: string;
        waitingForModel: string;
        waitingHintLocal: string;
        sendingBtn: string;
        stopBtn: string;
        stopAria: string;
        coldStartHint: string;
        awaitingFirstResponseHint: string;
        otherModelLoadedHint: (count: number) => string;
        diagToggle: string;
        errorBadge: string;
        stages: Record<string, string>;
        errorBadges: Partial<Record<AiModelErrorCategory, string>>;
      }
    > = {
      en: {
        copy: 'Copy',
        copied: 'Copied',
        copyFailed: 'Copy failed',
        copyAria: 'Copy message text',
        waitingForModel: 'Waiting for response...',
        waitingHintLocal: 'Generating with local model',
        sendingBtn: 'Sending...',
        stopBtn: 'Stop',
        stopAria: 'Stop generating response',
        coldStartHint: 'First request after startup or switching models may take longer while loading into memory.',
        awaitingFirstResponseHint: 'Model is loaded in memory; waiting for first response (may be evaluating prompt, busy with another request, or queued).',
        otherModelLoadedHint: (count) =>
          `${count} other model${count === 1 ? '' : 's'} currently loaded in memory—resource contention or swapping may slow responses.`,
        diagToggle: 'Diagnostic details (no message content)',
        errorBadge: 'Request failed',
        stages: {
          connecting: 'Connecting to model...',
          model_loading: 'Loading model into memory...',
          awaiting_first_response: 'Model loaded — waiting for first response...',
          request_queued: 'Waiting in server queue...',
          thinking: 'Model is thinking...',
          generating: 'Generating response...',
        },
        errorBadges: {
          ollama_unreachable: 'Server unreachable',
          model_unavailable: 'Model unavailable',
          model_unsupported: 'Not a chat model',
          model_loading_timeout: 'Model load timeout',
          first_response_timeout: 'First response timeout',
          request_queued_timeout: 'Server busy timeout',
          generation_stalled: 'No output received',
          generation_timeout: 'Generation timeout',
          insufficient_resources: 'Insufficient resources',
          invalid_response: 'Incomplete response',
          empty_response: 'Empty response',
          runtime_error: 'Runtime error',
          missing_model: 'No model selected',
          offline_cloud: 'Offline',
        },
      },
      'zh-TW': {
        copy: '複製',
        copied: '已複製',
        copyFailed: '複製失敗',
        copyAria: '複製此則訊息文字',
        waitingForModel: '正在等待模型回應...',
        waitingHintLocal: '正在由本機模型產生回覆',
        sendingBtn: '處理中...',
        stopBtn: '停止',
        stopAria: '停止生成回覆',
        coldStartHint: '首次啟動或切換模型時，需要較多時間將模型載入記憶體。',
        awaitingFirstResponseHint: '模型已載入記憶體，正在等待第一個回應（可能正在處理提示詞、與其他請求競爭資源或內部排隊中）。',
        otherModelLoadedHint: (count) =>
          `目前另有 ${count} 個模型載入於記憶體中，資源競爭或模型切換可能會拖慢回應速度。`,
        diagToggle: '診斷資訊（不含對話內容）',
        errorBadge: '回應失敗',
        stages: {
          connecting: '正在連線至模型...',
          model_loading: '模型正在載入記憶體...',
          awaiting_first_response: '模型已載入，等待初始回應...',
          request_queued: '正在伺服器佇列等待...',
          thinking: '模型正在思考中...',
          generating: '正在生成回覆...',
        },
        errorBadges: {
          ollama_unreachable: '無法連線服務',
          model_unavailable: '找不到模型',
          model_unsupported: '模型不支援對話',
          model_loading_timeout: '模型載入逾時',
          first_response_timeout: '等待初始回應逾時',
          request_queued_timeout: '伺服器忙碌逾時',
          generation_stalled: '未收到模型輸出',
          generation_timeout: '生成逾時',
          insufficient_resources: '記憶體／資源不足',
          invalid_response: '回覆格式不完整',
          empty_response: '模型回傳空白',
          runtime_error: '執行階段錯誤',
          missing_model: '未選擇模型',
          offline_cloud: '目前離線',
        },
      },
      'zh-CN': {
        copy: '复制',
        copied: '已复制',
        copyFailed: '复制失败',
        copyAria: '复制此条消息文本',
        waitingForModel: '正在等待模型响应...',
        waitingHintLocal: '正在由本地模型生成回复',
        sendingBtn: '处理中...',
        stopBtn: '停止',
        stopAria: '停止生成回复',
        coldStartHint: '首次启动或切换模型时，需要较长时间将模型加载到内存。',
        awaitingFirstResponseHint: '模型已加载在内存中，正在等待首个响应（可能正在处理提示词、与其他请求竞争资源或内部排队中）。',
        otherModelLoadedHint: (count) =>
          `当前另有 ${count} 个模型加载在内存中，资源竞争或模型切换可能会减慢响应速度。`,
        diagToggle: '诊断信息（不含对话内容）',
        errorBadge: '响应失败',
        stages: {
          connecting: '正在连接模型...',
          model_loading: '模型正在加载到内存...',
          awaiting_first_response: '模型已加载，等待初始响应...',
          request_queued: '正在服务器队列等待...',
          thinking: '模型正在思考...',
          generating: '正在生成回复...',
        },
        errorBadges: {
          ollama_unreachable: '无法连接服务',
          model_unavailable: '未找到模型',
          model_unsupported: '模型不支持对话',
          model_loading_timeout: '模型加载超时',
          first_response_timeout: '等待初始响应超时',
          request_queued_timeout: '服务器繁忙超时',
          generation_stalled: '未收到输出',
          generation_timeout: '生成超时',
          insufficient_resources: '内存/资源不足',
          invalid_response: '响应不完整',
          empty_response: '返回空白',
          runtime_error: '运行时错误',
          missing_model: '未选择模型',
          offline_cloud: '当前离线',
        },
      },
      ja: {
        copy: 'コピー',
        copied: 'コピー済み',
        copyFailed: 'コピー失敗',
        copyAria: 'メッセージをコピー',
        waitingForModel: 'モデルの応答を待っています...',
        waitingHintLocal: 'ローカルモデルで生成中',
        sendingBtn: '処理中...',
        stopBtn: '停止',
        stopAria: '応答の生成を停止',
        coldStartHint: '起動後やモデル切り替え後の初回リクエストは、メモリへの読み込みに時間がかかる場合があります。',
        awaitingFirstResponseHint: 'モデルはメモリに読み込み済みです。初回応答を待機中（プロンプト処理・他リクエストとの競合・内部待機の可能性があります）。',
        otherModelLoadedHint: (count) =>
          `現在、他に ${count} 個のモデルがメモリに読み込まれています。競合や切り替えで応答が遅くなる場合があります。`,
        diagToggle: '診断情報（会話内容は含まれません）',
        errorBadge: '応答エラー',
        stages: {
          connecting: 'モデルに接続中...',
          model_loading: 'モデルを読み込み中...',
          awaiting_first_response: '読み込み済み・初回応答待ち...',
          request_queued: 'サーバーの順番待ち中...',
          thinking: 'モデルが思考中...',
          generating: '応答を生成中...',
        },
        errorBadges: {
          ollama_unreachable: 'サーバーに接続不可',
          model_unavailable: 'モデル未検出',
          model_unsupported: 'チャット非対応モデル',
          model_loading_timeout: '読み込みタイムアウト',
          first_response_timeout: '初回応答タイムアウト',
          request_queued_timeout: 'サーバー混雑タイムアウト',
          generation_stalled: '出力なし',
          generation_timeout: '生成タイムアウト',
          insufficient_resources: 'リソース不足',
          invalid_response: '不完全な応答',
          empty_response: '空の応答',
          runtime_error: 'ランタイムエラー',
          missing_model: 'モデル未選択',
          offline_cloud: 'オフライン',
        },
      },
      ko: {
        copy: '복사',
        copied: '복사됨',
        copyFailed: '복사 실패',
        copyAria: '메시지 내용 복사',
        waitingForModel: '모델 응답을 기다리는 중...',
        waitingHintLocal: '로컬 모델에서 생성 중',
        sendingBtn: '처리 중...',
        stopBtn: '중지',
        stopAria: '응답 생성 중지',
        coldStartHint: '시작 후 또는 모델 전환 후 첫 요청은 메모리 로딩에 시간이 더 걸릴 수 있습니다.',
        awaitingFirstResponseHint: '모델이 메모리에 로드되었으며 첫 응답을 기다리는 중입니다(프롬프트 처리, 다른 요청과 경합 또는 내부 대기 가능).',
        otherModelLoadedHint: (count) =>
          `현재 다른 모델 ${count}개가 메모리에 로드되어 있어 리소스 경합이나 전환으로 응답이 느려질 수 있습니다.`,
        diagToggle: '진단 정보 (대화 내용 미포함)',
        errorBadge: '응답 실패',
        stages: {
          connecting: '모델에 연결 중...',
          model_loading: '모델을 불러오는 중...',
          awaiting_first_response: '로드됨 — 첫 응답 대기 중...',
          request_queued: '서버 대기열에서 대기 중...',
          thinking: '모델이 추론 중...',
          generating: '응답 생성 중...',
        },
        errorBadges: {
          ollama_unreachable: '서버 연결 불가',
          model_unavailable: '모델 없음',
          model_unsupported: '채팅 미지원 모델',
          model_loading_timeout: '모델 로드 시간 초과',
          first_response_timeout: '첫 응답 시간 초과',
          request_queued_timeout: '서버 혼잡 시간 초과',
          generation_stalled: '출력 없음',
          generation_timeout: '생성 시간 초과',
          insufficient_resources: '리소스 부족',
          invalid_response: '불완전한 응답',
          empty_response: '빈 응답',
          runtime_error: '런타임 오류',
          missing_model: '모델 미선택',
          offline_cloud: '오프라인',
        },
      },
    };
    return map[language] ?? map['zh-TW'];
  }, [language]);

  const handleCopyMessage = async (msgId: string, content: string) => {
    const ok = await copyTextToClipboard(content);
    if (ok) {
      setCopyFailedMsgId(null);
      setCopiedMsgId(msgId);
      window.setTimeout(() => {
        setCopiedMsgId((prev) => (prev === msgId ? null : prev));
      }, 1800);
    } else {
      setCopiedMsgId(null);
      setCopyFailedMsgId(msgId);
      window.setTimeout(() => {
        setCopyFailedMsgId((prev) => (prev === msgId ? null : prev));
      }, 2400);
    }
  };

  const workspaceCounts = useMemo(() => {
    if (!canvasItems && !creativeCanvases && !archiveRecords && !researchRecords) return null;
    return getAuthorisedWorkspaceCounts({
      buddyId: activeBuddyId,
      canvasItems,
      creativeCanvases,
      archiveRecords,
      researchRecords,
      chatThreads: threads,
      messageAnnotations,
    });
  }, [
    activeBuddyId,
    canvasItems,
    creativeCanvases,
    archiveRecords,
    researchRecords,
    threads,
    messageAnnotations,
  ]);

  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia('(max-width: 767px)').matches;
  });

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)');
    const sync = () => setIsMobileViewport(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  const [inputValue, setInputValue] = useState('');
  const [pendingAttachments, setPendingAttachments] = useState<ChatAttachment[]>([]);
  const [threadSidebarOpen, setThreadSidebarOpen] = useState(() => {
    if (isSidebarMode) return false;
    if (
      typeof window !== 'undefined' &&
      window.matchMedia('(max-width: 767px)').matches
    ) {
      return false;
    }
    return true;
  });

  // Search & lightweight filtering
  const [threadSearch, setThreadSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(threadSearch);
    }, 120);
    return () => window.clearTimeout(timer);
  }, [threadSearch]);

  const [showFilters, setShowFilters] = useState(false);
  const [folderFilter, setFolderFilter] = useState<string>('all');
  const [tagFilterIds, setTagFilterIds] = useState<string[]>([]);
  const [visibleMatchLimit, setVisibleMatchLimit] = useState(THREAD_LIST_PAGE_SIZE);
  const [visibleRecentLimit, setVisibleRecentLimit] = useState(THREAD_LIST_PAGE_SIZE);

  // Sidebar collapsible sections
  const [showStarredList, setShowStarredList] = useState(true);
  const [expandedFolders, setExpandedFolders] = useState<Record<string, boolean>>({});
  const [showUngroupedOldList, setShowUngroupedOldList] = useState(true);
  const [showArchivedList, setShowArchivedList] = useState(false);

  // Lightweight inline Folder & Tag management
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [folderMenuId, setFolderMenuId] = useState<string | null>(null);
  const [renamingFolderId, setRenamingFolderId] = useState<string | null>(null);
  const [renameFolderDraft, setRenameFolderDraft] = useState('');
  const [deletingFolderId, setDeletingFolderId] = useState<string | null>(null);
  const [deleteFolderMoveTo, setDeleteFolderMoveTo] = useState<string>('');

  const [showTagManager, setShowTagManager] = useState(false);
  const [newTagManagerName, setNewTagManagerName] = useState('');
  const [renamingTagId, setRenamingTagId] = useState<string | null>(null);
  const [renameTagDraft, setRenameTagDraft] = useState('');
  const [confirmDeleteTagId, setConfirmDeleteTagId] = useState<string | null>(null);

  // Conversation row popover & inline rename / delete
  const [openThreadMenuKey, setOpenThreadMenuKey] = useState<string | null>(null);
  const [inlineNewFolderDraft, setInlineNewFolderDraft] = useState('');
  const [inlineNewTagDraft, setInlineNewTagDraft] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Active conversation header quick popovers
  const [headerFolderMenuOpen, setHeaderFolderMenuOpen] = useState(false);
  const [headerTagMenuOpen, setHeaderTagMenuOpen] = useState(false);
  const [headerTagDraft, setHeaderTagDraft] = useState('');

  const fileInputRef = useRef<HTMLInputElement>(null);
  const messageEndRef = useRef<HTMLDivElement>(null);

  const activeThread =
    threads.find((tItem) => tItem.id === activeThreadId) ?? threads[0] ?? null;

  useEffect(() => {
    if (prefillPrompt && prefillPrompt.trim().length > 0) {
      setInputValue((prev) =>
        prev ? `${prev}\n\n${prefillPrompt}` : prefillPrompt
      );
      onConsumePrefill?.();
    }
  }, [prefillPrompt, onConsumePrefill]);

  const stopTargetThreadId = activeThread?.id ?? activeThreadId;

  useEffect(() => {
    messageEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeThread?.messages.length, isSending, activeRequestProgress?.stage]);

  useEffect(() => {
    setVisibleMatchLimit(THREAD_LIST_PAGE_SIZE);
  }, [debouncedSearch, folderFilter, tagFilterIds]);

  // Clear stale folder/tag filters if deleted
  useEffect(() => {
    if (
      folderFilter !== 'all' &&
      folderFilter !== 'ungrouped' &&
      !folders.some((f) => f.id === folderFilter)
    ) {
      setFolderFilter('all');
    }
  }, [folders, folderFilter]);

  useEffect(() => {
    setTagFilterIds((prev) => prev.filter((tid) => tags.some((tg) => tg.id === tid)));
  }, [tags]);

  const foldersById = useMemo(
    () => new Map(folders.map((f) => [f.id, f])),
    [folders]
  );
  const tagsById = useMemo(() => new Map(tags.map((tg) => [tg.id, tg])), [tags]);

  const hasActiveQueryOrFilters =
    debouncedSearch.trim().length > 0 ||
    folderFilter !== 'all' ||
    tagFilterIds.length > 0;

  const activeFilterCount =
    (folderFilter !== 'all' ? 1 : 0) + tagFilterIds.length;

  const {
    matchingActiveThreads,
    matchingArchivedThreads,
    recentThreads,
    starredThreads,
    ungroupedPreviousThreads,
    archivedThreads,
    activeThreadsByFolder,
    totalThreadsByFolder,
    tagUsageCounts,
  } = useMemo(() => {
    const sorted = [...threads].sort((a, b) => b.updatedAt - a.updatedAt);

    const activeAll = sorted.filter((tItem) => !tItem.isArchived);
    const archivedAll = sorted.filter((tItem) => Boolean(tItem.isArchived));

    const filtered = hasActiveQueryOrFilters
      ? filterChatThreads(sorted, {
          searchQuery: debouncedSearch,
          folderFilter,
          tagIds: tagFilterIds,
          foldersById,
          tagsById,
        })
      : sorted;

    const matchActive = filtered.filter((tItem) => !tItem.isArchived);
    const matchArchived = filtered.filter((tItem) => Boolean(tItem.isArchived));

    const sevenDaysAgo = Date.now() - 86400000 * 7;
    const recent = activeAll.filter((tItem) => tItem.updatedAt >= sevenDaysAgo);
    const starred = activeAll.filter((tItem) => Boolean(tItem.isStarred));
    const ungroupedPrev = activeAll.filter(
      (tItem) => !tItem.folderId && tItem.updatedAt < sevenDaysAgo
    );

    const activeFolderMap = new Map<string, ChatThread[]>();
    const totalFolderMap = new Map<string, number>();
    const tagCounts = new Map<string, number>();

    sorted.forEach((th) => {
      if (th.folderId) {
        totalFolderMap.set(th.folderId, (totalFolderMap.get(th.folderId) ?? 0) + 1);
        if (!th.isArchived) {
          const list = activeFolderMap.get(th.folderId) ?? [];
          list.push(th);
          activeFolderMap.set(th.folderId, list);
        }
      }
      (th.tagIds ?? []).forEach((tid) => {
        tagCounts.set(tid, (tagCounts.get(tid) ?? 0) + 1);
      });
    });

    return {
      matchingActiveThreads: matchActive,
      matchingArchivedThreads: matchArchived,
      recentThreads: recent,
      starredThreads: starred,
      ungroupedPreviousThreads: ungroupedPrev,
      archivedThreads: archivedAll,
      activeThreadsByFolder: activeFolderMap,
      totalThreadsByFolder: totalFolderMap,
      tagUsageCounts: tagCounts,
    };
  }, [
    threads,
    hasActiveQueryOrFilters,
    debouncedSearch,
    folderFilter,
    tagFilterIds,
    foldersById,
    tagsById,
  ]);

  const clearSearchAndFilters = () => {
    setThreadSearch('');
    setDebouncedSearch('');
    setFolderFilter('all');
    setTagFilterIds([]);
  };

  const toggleTagFilter = (tagId: string) => {
    setTagFilterIds((prev) =>
      prev.includes(tagId)
        ? prev.filter((id) => id !== tagId)
        : [...prev, tagId]
    );
  };

  const handleAttachFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;

    const added: ChatAttachment[] = [];
    for (const file of Array.from(fileList)) {
      const isImage = file.type.startsWith('image/');
      let textExcerpt: string | undefined;
      if (
        !isImage &&
        (file.type.startsWith('text/') || /\.(txt|md|json)$/i.test(file.name))
      ) {
        try {
          textExcerpt = (await file.text()).slice(0, 600);
        } catch {
          textExcerpt = undefined;
        }
      }
      added.push({
        id: `att_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: file.name,
        mimeType: file.type || 'application/octet-stream',
        size: file.size,
        kind: isImage ? 'image' : 'document',
        blob: file,
        textExcerpt,
      });
    }
    setPendingAttachments((prev) => [...prev, ...added]);
  };

  const handleSend = () => {
    if (!activeThread || activeThread.isArchived || isSending) return;
    const trimmed = inputValue.trim();
    if (!trimmed && pendingAttachments.length === 0) return;

    onSendMessage(activeThread.id, trimmed, pendingAttachments);
    setInputValue('');
    setPendingAttachments([]);
    setConfirmClear(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const startRename = (thread: ChatThread) => {
    setOpenThreadMenuKey(null);
    setRenamingId(thread.id);
    setRenameDraft(thread.title);
  };

  const commitRename = (id: string) => {
    const trimmed = renameDraft.trim();
    if (trimmed) {
      onRenameThread(id, trimmed);
    }
    setRenamingId(null);
  };

  const shouldOverlaySidebar = isSidebarMode || isMobileViewport;

  const renderThreadRow = (thread: ChatThread, sectionPrefix: string) => {
    const rowKey = `${sectionPrefix}_${thread.id}`;
    const isCurrent = thread.id === activeThread?.id;
    const isRenaming = renamingId === thread.id;
    const isConfirmingDel = confirmDeleteId === thread.id;
    const isMenuOpen = openThreadMenuKey === rowKey;
    const threadFolder = thread.folderId
      ? foldersById.get(thread.folderId) ?? null
      : null;
    const threadTags = (thread.tagIds ?? [])
      .map((tid) => tagsById.get(tid))
      .filter((tg): tg is ChatTag => Boolean(tg));

    return (
      <div
        key={rowKey}
        className={`relative group rounded-lg px-2.5 py-2 transition-colors min-w-0 ${
          isCurrent
            ? 'bg-white dark:bg-[#2A2C29] shadow-xs border border-[#1E1F1C]/8 dark:border-white/10'
            : 'hover:bg-white/65 dark:hover:bg-white/5'
        }`}
      >
        {isRenaming ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              commitRename(thread.id);
            }}
            className="flex items-center gap-1"
          >
            <input
              type="text"
              value={renameDraft}
              onChange={(e) => setRenameDraft(e.target.value)}
              autoFocus
              aria-label={t.chat.renameInputAria}
              className="flex-1 min-w-0 px-2 py-1 text-xs rounded bg-[#FAF9F5] dark:bg-[#1A1B19] border border-[#2F5E4E] text-[#1E1F1C] dark:text-[#ECEAE4] focus:outline-none"
            />
            <button
              type="submit"
              aria-label={t.chat.confirmRenameAria}
              className="p-1.5 text-[#2F5E4E] dark:text-[#6BAF96] cursor-pointer shrink-0"
            >
              <Check className="w-3.5 h-3.5" />
            </button>
          </form>
        ) : isConfirmingDel ? (
          <div className="flex items-center justify-between gap-2 text-xs min-w-0">
            <span className="text-red-700 dark:text-red-400 truncate">
              {t.chat.confirmDeleteShort}
            </span>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => {
                  onDeleteThread(thread.id);
                  setConfirmDeleteId(null);
                }}
                className="px-2 py-1 rounded bg-red-700 text-white cursor-pointer"
              >
                {t.chat.delete}
              </button>
              <button
                type="button"
                onClick={() => setConfirmDeleteId(null)}
                className="px-2 py-1 rounded bg-[#EFECE5] dark:bg-[#323430] text-[#1E1F1C] dark:text-[#ECEAE4] cursor-pointer"
              >
                {t.chat.cancel}
              </button>
            </div>
          </div>
        ) : (
          <div className="flex items-start justify-between gap-1 min-w-0">
            <button
              type="button"
              onClick={() => {
                onSelectThread(thread.id);
                setOpenThreadMenuKey(null);
                if (shouldOverlaySidebar) setThreadSidebarOpen(false);
              }}
              className="flex-1 min-w-0 text-left cursor-pointer py-0.5"
            >
              <div className="flex items-center gap-1 min-w-0">
                {thread.isStarred && (
                  <Star className="w-3 h-3 text-[#C28D38] fill-[#C28D38] shrink-0" />
                )}
                <span className="text-xs font-medium text-[#1E1F1C] dark:text-[#ECEAE4] truncate">
                  {thread.title}
                </span>
              </div>
              <div className="text-[10.5px] text-[#7A7770] dark:text-[#9D9A93] mt-0.5 font-tabular truncate">
                {t.chat.messageCount(thread.messages.length)} ·{' '}
                {formatRelativeOrDate(thread.updatedAt, language)}
              </div>

              {(threadFolder || threadTags.length > 0) && (
                <div className="flex flex-wrap items-center gap-1 mt-1 min-w-0">
                  {threadFolder && sectionPrefix !== `folder_${threadFolder.id}` && (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#E7ECE9] dark:bg-[#22322B] text-[10px] text-[#2F5E4E] dark:text-[#78C4A8] max-w-[120px] truncate">
                      <Folder className="w-2.5 h-2.5 shrink-0" />
                      <span className="truncate">{threadFolder.name}</span>
                    </span>
                  )}
                  {threadTags.slice(0, 2).map((tg) => (
                    <span
                      key={tg.id}
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#EFECE5] dark:bg-[#232421] text-[10px] text-[#4F4D47] dark:text-[#C2BEB5] max-w-[90px] truncate"
                    >
                      <span
                        className="w-1.5 h-1.5 rounded-full shrink-0"
                        style={{ backgroundColor: tg.color ?? '#2F5E4E' }}
                      />
                      <span className="truncate">{tg.name}</span>
                    </span>
                  ))}
                  {threadTags.length > 2 && (
                    <span className="text-[10px] text-[#7A7770] dark:text-[#9D9A93]">
                      +{threadTags.length - 2}
                    </span>
                  )}
                </div>
              )}
            </button>

            <div className="flex items-center gap-0.5 shrink-0 pt-0.5">
              <button
                type="button"
                onClick={() => onToggleStarThread(thread.id)}
                title={thread.isStarred ? org.unstarThread : org.starThread}
                aria-label={thread.isStarred ? org.unstarThread : org.starThread}
                className={`p-1 rounded cursor-pointer transition-opacity ${
                  thread.isStarred
                    ? 'text-[#C28D38] opacity-100'
                    : 'text-[#6E6C66] dark:text-[#9D9A93] opacity-75 md:opacity-0 md:group-hover:opacity-100 focus:opacity-100 hover:text-[#C28D38]'
                }`}
              >
                <Star
                  className={`w-3.5 h-3.5 ${
                    thread.isStarred ? 'fill-[#C28D38]' : ''
                  }`}
                />
              </button>

              <button
                type="button"
                onClick={() => {
                  setOpenThreadMenuKey((prev) => (prev === rowKey ? null : rowKey));
                  setInlineNewFolderDraft('');
                  setInlineNewTagDraft('');
                }}
                title={org.moreActionsAria}
                aria-label={org.moreActionsAria}
                aria-expanded={isMenuOpen}
                className="p-1 rounded text-[#6E6C66] dark:text-[#9D9A93] hover:text-[#1E1F1C] dark:hover:text-white hover:bg-[#1E1F1C]/6 dark:hover:bg-white/10 cursor-pointer"
              >
                <MoreHorizontal className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Lightweight Inline Three-Dot Popover Menu */}
        {isMenuOpen && !isRenaming && !isConfirmingDel && (
          <div className="mt-2 p-2.5 rounded-lg bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/15 shadow-md space-y-2.5 text-xs min-w-0">
            {/* Folder Assignment */}
            <div className="space-y-1">
              <div className="text-[10.5px] font-semibold text-[#6E6C66] dark:text-[#9D9A93] flex items-center gap-1">
                <Folder className="w-3 h-3" />
                <span>{org.moveToFolder}</span>
              </div>
              <select
                value={thread.folderId ?? ''}
                onChange={(e) =>
                  onMoveThreadToFolder(thread.id, e.target.value || null)
                }
                aria-label={org.moveToFolder}
                className="w-full min-w-0 px-2 py-1 text-xs rounded bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4] focus:outline-none focus:border-[#2F5E4E]"
              >
                <option value="">{org.ungroupedFolder}</option>
                {folders.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const created = onCreateFolder(inlineNewFolderDraft);
                  if (created) {
                    onMoveThreadToFolder(thread.id, created.id);
                    setExpandedFolders((prev) => ({ ...prev, [created.id]: true }));
                    setInlineNewFolderDraft('');
                  }
                }}
                className="flex items-center gap-1 pt-0.5"
              >
                <input
                  type="text"
                  value={inlineNewFolderDraft}
                  onChange={(e) => setInlineNewFolderDraft(e.target.value)}
                  placeholder={org.newFolderPlaceholder}
                  className="flex-1 min-w-0 px-2 py-1 text-[11px] rounded bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/10 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4] focus:outline-none"
                />
                <button
                  type="submit"
                  className="px-2 py-1 text-[11px] font-medium rounded bg-[#EFECE5] dark:bg-[#2A2C29] text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#E5E0D5] dark:hover:bg-[#353733] cursor-pointer shrink-0"
                >
                  {org.createFolderBtn}
                </button>
              </form>
            </div>

            {/* Tag Assignment */}
            <div className="space-y-1 pt-1.5 border-t border-[#1E1F1C]/8 dark:border-white/10">
              <div className="text-[10.5px] font-semibold text-[#6E6C66] dark:text-[#9D9A93] flex items-center gap-1">
                <Tag className="w-3 h-3" />
                <span>{org.tagsLabel}</span>
              </div>
              {tags.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {tags.map((tg) => {
                    const selected = (thread.tagIds ?? []).includes(tg.id);
                    return (
                      <button
                        key={tg.id}
                        type="button"
                        onClick={() => onToggleThreadTag(thread.id, tg.id)}
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] border transition-colors cursor-pointer max-w-full ${
                          selected
                            ? 'bg-[#2F5E4E] text-white border-[#2F5E4E]'
                            : 'bg-[#FAF9F5] dark:bg-[#171816] text-[#4F4D47] dark:text-[#C2BEB5] border-[#1E1F1C]/12 dark:border-white/12'
                        }`}
                      >
                        <span
                          className="w-1.5 h-1.5 rounded-full shrink-0"
                          style={{
                            backgroundColor: selected
                              ? '#FFFFFF'
                              : (tg.color ?? '#2F5E4E'),
                          }}
                        />
                        <span className="truncate">{tg.name}</span>
                      </button>
                    );
                  })}
                </div>
              )}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const created = onCreateTag(inlineNewTagDraft);
                  if (created) {
                    if (!(thread.tagIds ?? []).includes(created.id)) {
                      onToggleThreadTag(thread.id, created.id);
                    }
                    setInlineNewTagDraft('');
                  }
                }}
                className="flex items-center gap-1 pt-0.5"
              >
                <input
                  type="text"
                  value={inlineNewTagDraft}
                  onChange={(e) => setInlineNewTagDraft(e.target.value)}
                  placeholder={org.addTagPlaceholder}
                  className="flex-1 min-w-0 px-2 py-1 text-[11px] rounded bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/10 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4] focus:outline-none"
                />
                <button
                  type="submit"
                  className="px-2 py-1 text-[11px] font-medium rounded bg-[#EFECE5] dark:bg-[#2A2C29] text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#E5E0D5] dark:hover:bg-[#353733] cursor-pointer shrink-0"
                >
                  {org.addTagBtn}
                </button>
              </form>
            </div>

            {/* Row Management Actions: Rename / Archive / Delete */}
            <div className="flex flex-wrap items-center gap-1 pt-1.5 border-t border-[#1E1F1C]/8 dark:border-white/10">
              <button
                type="button"
                onClick={() => startRename(thread)}
                className="flex items-center gap-1 px-2 py-1 rounded text-[11px] text-[#4F4D47] dark:text-[#C2BEB5] hover:bg-[#EFECE5] dark:hover:bg-white/10 cursor-pointer"
              >
                <Pencil className="w-3 h-3" />
                <span>{t.chat.renameThread}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onToggleArchiveThread(thread.id, !thread.isArchived);
                  setOpenThreadMenuKey(null);
                }}
                className="flex items-center gap-1 px-2 py-1 rounded text-[11px] text-[#4F4D47] dark:text-[#C2BEB5] hover:bg-[#EFECE5] dark:hover:bg-white/10 cursor-pointer"
              >
                {thread.isArchived ? (
                  <ArchiveRestore className="w-3 h-3" />
                ) : (
                  <Archive className="w-3 h-3" />
                )}
                <span>
                  {thread.isArchived
                    ? t.chat.unarchiveThread
                    : t.chat.archiveThread}
                </span>
              </button>
              {threads.length > 1 && (
                <button
                  type="button"
                  onClick={() => {
                    setOpenThreadMenuKey(null);
                    setConfirmDeleteId(thread.id);
                  }}
                  className="flex items-center gap-1 px-2 py-1 rounded text-[11px] text-red-700 dark:text-red-400 hover:bg-red-500/10 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>{t.chat.deleteThread}</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    );
  };

  const activeThreadFolder = activeThread?.folderId
    ? foldersById.get(activeThread.folderId) ?? null
    : null;
  const activeThreadTags = (activeThread?.tagIds ?? [])
    .map((tid) => tagsById.get(tid))
    .filter((tg): tg is ChatTag => Boolean(tg));

  return (
    <section
      aria-label={t.chat.sectionAria}
      className="flex h-full min-w-0 bg-[#FAF9F5] dark:bg-[#1C1D1B] relative overflow-hidden"
    >
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="image/*,.txt,.md,.pdf,.json,.csv,.doc,.docx"
        className="hidden"
        onChange={(e) => {
          void handleAttachFiles(e.target.files);
          e.target.value = '';
        }}
      />

      {/* Overlay backdrop for Mobile or Sidebar Drawer */}
      {threadSidebarOpen && shouldOverlaySidebar && (
        <div
          className="absolute inset-0 z-20 bg-black/35 backdrop-blur-[1px]"
          onClick={() => setThreadSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Persistent Lightweight Chat Sidebar */}
      {threadSidebarOpen && (
        <aside
          aria-label={t.chat.sidebarAria}
          className={`${
            isSidebarMode
              ? 'absolute inset-y-0 left-0 z-30 w-[280px] max-w-[88%] shadow-xl'
              : isMobileViewport
                ? 'absolute inset-y-0 left-0 z-30 w-[86vw] max-w-[310px] shadow-xl'
                : 'w-[272px] shrink-0'
          } flex flex-col bg-[#F2EFE8] dark:bg-[#171816] border-r border-[#1E1F1C]/10 dark:border-white/10 min-w-0`}
        >
          {/* Sidebar Header: New Chat + Collapse + Search + Filter Toggle */}
          <div className="p-3 border-b border-[#1E1F1C]/8 dark:border-white/10 space-y-2 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  onCreateThread();
                  if (shouldOverlaySidebar) setThreadSidebarOpen(false);
                }}
                className="flex-1 min-w-0 flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg bg-[#2F5E4E] hover:bg-[#264D40] text-white transition-colors cursor-pointer"
              >
                <MessageSquarePlus className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{t.chat.newChat}</span>
              </button>
              <button
                type="button"
                onClick={() => setThreadSidebarOpen(false)}
                title={t.chat.closeRecentDrawer}
                aria-label={t.chat.closeRecentDrawer}
                className="p-2 rounded-md text-[#5D5B55] dark:text-[#A8A49B] hover:text-[#1E1F1C] dark:hover:text-white hover:bg-[#1E1F1C]/6 dark:hover:bg-white/10 cursor-pointer shrink-0"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <div className="relative flex-1 min-w-0 flex items-center">
                <Search className="w-3.5 h-3.5 text-[#6E6C66] dark:text-[#9D9A93] absolute left-2.5 pointer-events-none" />
                <input
                  type="text"
                  value={threadSearch}
                  onChange={(e) => setThreadSearch(e.target.value)}
                  placeholder={t.chat.searchPlaceholder}
                  aria-label={t.chat.searchAria}
                  className="w-full min-w-0 pl-8 pr-7 py-1.5 text-xs rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4] placeholder:text-[#8A8780] focus:outline-none focus:border-[#2F5E4E]"
                />
                {threadSearch && (
                  <button
                    type="button"
                    onClick={() => {
                      setThreadSearch('');
                      setDebouncedSearch('');
                    }}
                    aria-label={org.clearSearchAndFilters}
                    className="absolute right-2 p-0.5 text-[#7A7770] hover:text-[#1E1F1C] dark:hover:text-white cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => setShowFilters((prev) => !prev)}
                aria-label={org.filterToggleAria}
                aria-expanded={showFilters}
                className={`relative p-1.5 rounded-md border transition-colors cursor-pointer shrink-0 ${
                  showFilters || activeFilterCount > 0
                    ? 'bg-[#2F5E4E] text-white border-[#2F5E4E]'
                    : 'bg-white dark:bg-[#232421] border-[#1E1F1C]/10 dark:border-white/12 text-[#5D5B55] dark:text-[#A8A49B] hover:text-[#1E1F1C] dark:hover:text-white'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                {activeFilterCount > 0 && (
                  <span className="absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full bg-[#C28D38] text-[9px] font-bold text-white flex items-center justify-center">
                    {activeFilterCount}
                  </span>
                )}
              </button>
            </div>

            {/* Compact Folder & Tag Filter Strip */}
            {(showFilters || activeFilterCount > 0) && (
              <div className="p-2 rounded-lg bg-white/80 dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <select
                    value={folderFilter}
                    onChange={(e) => setFolderFilter(e.target.value)}
                    aria-label={org.filterFolderAria}
                    className="flex-1 min-w-0 px-2 py-1 text-[11px] rounded bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/10 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4] focus:outline-none"
                  >
                    <option value="all">{org.allFolders}</option>
                    <option value="ungrouped">{org.ungroupedFolder}</option>
                    {folders.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                  </select>

                  {hasActiveQueryOrFilters && (
                    <button
                      type="button"
                      onClick={clearSearchAndFilters}
                      className="text-[11px] text-[#2F5E4E] dark:text-[#78C4A8] hover:underline shrink-0 cursor-pointer"
                    >
                      {org.clearSearchAndFilters}
                    </button>
                  )}
                </div>

                {tags.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {tags.map((tg) => {
                      const active = tagFilterIds.includes(tg.id);
                      return (
                        <button
                          key={tg.id}
                          type="button"
                          onClick={() => toggleTagFilter(tg.id)}
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10.5px] border transition-colors cursor-pointer max-w-full ${
                            active
                              ? 'bg-[#2F5E4E] text-white border-[#2F5E4E]'
                              : 'bg-[#FAF9F5] dark:bg-[#171816] text-[#4F4D47] dark:text-[#C2BEB5] border-[#1E1F1C]/10 dark:border-white/12'
                          }`}
                        >
                          <span
                            className="w-1.5 h-1.5 rounded-full shrink-0"
                            style={{
                              backgroundColor: active
                                ? '#FFFFFF'
                                : (tg.color ?? '#2F5E4E'),
                            }}
                          />
                          <span className="truncate">{tg.name}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Sidebar Scrollable Sections */}
          <div className="flex-1 min-h-0 overflow-y-auto p-2.5 space-y-4">
            {hasActiveQueryOrFilters ? (
              /* Search & Filtered View */
              <div className="space-y-3">
                <div className="flex items-center justify-between px-2">
                  <span className="text-[11px] font-medium text-[#6E6C66] dark:text-[#9D9A93] font-tabular">
                    {org.matchingHeading(matchingActiveThreads.length)}
                  </span>
                  <button
                    type="button"
                    onClick={clearSearchAndFilters}
                    className="text-[11px] text-[#2F5E4E] dark:text-[#78C4A8] hover:underline cursor-pointer"
                  >
                    {org.clearSearchAndFilters}
                  </button>
                </div>

                {matchingActiveThreads.length === 0 &&
                matchingArchivedThreads.length === 0 ? (
                  <div className="px-2 py-5 text-center space-y-2">
                    <p className="text-xs text-[#6E6C66] dark:text-[#9D9A93]">
                      {org.noMatchingThreads}
                    </p>
                    <button
                      type="button"
                      onClick={clearSearchAndFilters}
                      className="px-2.5 py-1 text-[11px] font-medium rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4] cursor-pointer"
                    >
                      {org.clearSearchAndFilters}
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="space-y-1">
                      {matchingActiveThreads
                        .slice(0, visibleMatchLimit)
                        .map((th) => renderThreadRow(th, 'match'))}
                    </div>
                    {matchingActiveThreads.length > visibleMatchLimit && (
                      <button
                        type="button"
                        onClick={() =>
                          setVisibleMatchLimit(
                            (prev) => prev + THREAD_LIST_PAGE_SIZE
                          )
                        }
                        className="w-full py-1.5 text-[11px] font-medium rounded-md bg-white/75 dark:bg-[#232421] text-[#2F5E4E] dark:text-[#78C4A8] hover:bg-white dark:hover:bg-[#2A2C29] cursor-pointer"
                      >
                        {org.showMoreBtn(
                          matchingActiveThreads.length - visibleMatchLimit
                        )}
                      </button>
                    )}

                    {matchingArchivedThreads.length > 0 && (
                      <div className="pt-2 border-t border-[#1E1F1C]/8 dark:border-white/10">
                        <div className="px-2 mb-1 text-[11px] font-medium text-[#6E6C66] dark:text-[#9D9A93] font-tabular">
                          {t.chat.archivedHeading(matchingArchivedThreads.length)}
                        </div>
                        <div className="space-y-1">
                          {matchingArchivedThreads.map((th) =>
                            renderThreadRow(th, 'match_arch')
                          )}
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            ) : (
              /* Standard Lightweight Organization View */
              <>
                {/* Starred Section */}
                {starredThreads.length > 0 && (
                  <div>
                    <button
                      type="button"
                      onClick={() => setShowStarredList((prev) => !prev)}
                      className="w-full flex items-center justify-between px-2 mb-1 text-[11px] font-medium text-[#6E6C66] dark:text-[#9D9A93] hover:text-[#1E1F1C] dark:hover:text-white cursor-pointer"
                    >
                      <span className="flex items-center gap-1 font-tabular">
                        <Star className="w-3 h-3 text-[#C28D38] fill-[#C28D38]" />
                        <span>{org.starredHeading(starredThreads.length)}</span>
                      </span>
                      {showStarredList ? (
                        <ChevronDown className="w-3 h-3" />
                      ) : (
                        <ChevronRight className="w-3 h-3" />
                      )}
                    </button>
                    {showStarredList && (
                      <div className="space-y-1">
                        {starredThreads.map((th) =>
                          renderThreadRow(th, 'starred')
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* Recent Chats */}
                <div>
                  <div className="px-2 mb-1 text-[11px] font-medium text-[#6E6C66] dark:text-[#9D9A93] font-tabular">
                    {t.chat.recentHeading(recentThreads.length)}
                  </div>
                  {recentThreads.length === 0 ? (
                    <p className="px-2 py-1.5 text-xs text-[#8A8780] dark:text-[#78756E]">
                      {t.chat.noRecentThreads}
                    </p>
                  ) : (
                    <>
                      <div className="space-y-1">
                        {recentThreads
                          .slice(0, visibleRecentLimit)
                          .map((th) => renderThreadRow(th, 'recent'))}
                      </div>
                      {recentThreads.length > visibleRecentLimit && (
                        <button
                          type="button"
                          onClick={() =>
                            setVisibleRecentLimit(
                              (prev) => prev + THREAD_LIST_PAGE_SIZE
                            )
                          }
                          className="w-full mt-1 py-1.5 text-[11px] font-medium rounded-md bg-white/75 dark:bg-[#232421] text-[#2F5E4E] dark:text-[#78C4A8] hover:bg-white dark:hover:bg-[#2A2C29] cursor-pointer"
                        >
                          {org.showMoreBtn(
                            recentThreads.length - visibleRecentLimit
                          )}
                        </button>
                      )}
                    </>
                  )}
                </div>

                {/* Folders (1-level) + Lightweight Tag Manager Trigger */}
                <div className="pt-2 border-t border-[#1E1F1C]/8 dark:border-white/10 space-y-1.5">
                  <div className="flex items-center justify-between gap-1 px-2">
                    <span className="text-[11px] font-medium text-[#6E6C66] dark:text-[#9D9A93] font-tabular">
                      {org.foldersHeading(folders.length)}
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => setShowTagManager((prev) => !prev)}
                        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10.5px] cursor-pointer transition-colors ${
                          showTagManager
                            ? 'bg-[#2F5E4E] text-white'
                            : 'text-[#6E6C66] dark:text-[#9D9A93] hover:bg-white/70 dark:hover:bg-white/10'
                        }`}
                      >
                        <Tag className="w-3 h-3" />
                        <span>{org.manageTagsBtn}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setCreatingFolder((prev) => !prev);
                          setNewFolderName('');
                        }}
                        title={org.newFolderBtn}
                        aria-label={org.newFolderBtn}
                        className="p-1 rounded text-[#6E6C66] dark:text-[#9D9A93] hover:text-[#1E1F1C] dark:hover:text-white hover:bg-white/70 dark:hover:bg-white/10 cursor-pointer"
                      >
                        <FolderPlus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Inline New Folder Input */}
                  {creatingFolder && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const created = onCreateFolder(newFolderName);
                        if (created) {
                          setExpandedFolders((prev) => ({
                            ...prev,
                            [created.id]: true,
                          }));
                          setNewFolderName('');
                          setCreatingFolder(false);
                        }
                      }}
                      className="flex items-center gap-1 px-1.5"
                    >
                      <input
                        type="text"
                        value={newFolderName}
                        onChange={(e) => setNewFolderName(e.target.value)}
                        placeholder={org.newFolderPlaceholder}
                        autoFocus
                        className="flex-1 min-w-0 px-2 py-1 text-xs rounded bg-white dark:bg-[#232421] border border-[#2F5E4E] text-[#1E1F1C] dark:text-[#ECEAE4] focus:outline-none"
                      />
                      <button
                        type="submit"
                        className="px-2 py-1 text-[11px] font-medium rounded bg-[#2F5E4E] text-white cursor-pointer shrink-0"
                      >
                        {org.createFolderBtn}
                      </button>
                      <button
                        type="button"
                        onClick={() => setCreatingFolder(false)}
                        className="p-1 text-[#7A7770] cursor-pointer shrink-0"
                        aria-label={t.chat.cancel}
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </form>
                  )}

                  {/* Compact Inline Tag Manager */}
                  {showTagManager && (
                    <div className="mx-1 p-2 rounded-lg bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                          {org.tagsLabel} ({tags.length})
                        </span>
                        <button
                          type="button"
                          onClick={() => setShowTagManager(false)}
                          className="p-0.5 text-[#7A7770] hover:text-[#1E1F1C] dark:hover:text-white cursor-pointer"
                          aria-label={t.chat.cancel}
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          if (onCreateTag(newTagManagerName)) {
                            setNewTagManagerName('');
                          }
                        }}
                        className="flex items-center gap-1"
                      >
                        <input
                          type="text"
                          value={newTagManagerName}
                          onChange={(e) => setNewTagManagerName(e.target.value)}
                          placeholder={org.addTagPlaceholder}
                          className="flex-1 min-w-0 px-2 py-1 text-[11px] rounded bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4] focus:outline-none"
                        />
                        <button
                          type="submit"
                          className="px-2 py-1 text-[11px] font-medium rounded bg-[#2F5E4E] text-white cursor-pointer shrink-0"
                        >
                          {org.addTagBtn}
                        </button>
                      </form>

                      {tags.length === 0 ? (
                        <p className="text-[11px] text-[#8A8780]">
                          {org.noTagsYet}
                        </p>
                      ) : (
                        <div className="space-y-1 max-h-40 overflow-y-auto">
                          {tags.map((tg) => {
                            const count = tagUsageCounts.get(tg.id) ?? 0;
                            const isRen = renamingTagId === tg.id;
                            const isDel = confirmDeleteTagId === tg.id;
                            return (
                              <div
                                key={tg.id}
                                className="rounded px-1.5 py-1 bg-[#FAF9F5] dark:bg-[#171816] text-[11px] space-y-1"
                              >
                                {isRen ? (
                                  <form
                                    onSubmit={(e) => {
                                      e.preventDefault();
                                      onRenameTag(tg.id, renameTagDraft);
                                      setRenamingTagId(null);
                                    }}
                                    className="flex items-center gap-1"
                                  >
                                    <input
                                      type="text"
                                      value={renameTagDraft}
                                      onChange={(e) =>
                                        setRenameTagDraft(e.target.value)
                                      }
                                      autoFocus
                                      className="flex-1 min-w-0 px-1.5 py-0.5 text-[11px] rounded bg-white dark:bg-[#232421] border border-[#2F5E4E] text-[#1E1F1C] dark:text-[#ECEAE4] focus:outline-none"
                                    />
                                    <button
                                      type="submit"
                                      className="p-0.5 text-[#2F5E4E] dark:text-[#78C4A8] cursor-pointer"
                                      aria-label={t.chat.confirmRenameAria}
                                    >
                                      <Check className="w-3 h-3" />
                                    </button>
                                  </form>
                                ) : isDel ? (
                                  <div className="space-y-1">
                                    <div className="text-[10.5px] text-red-700 dark:text-red-400 break-words">
                                      {org.deleteTagConfirm(tg.name, count)}
                                    </div>
                                    <div className="flex items-center gap-1">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          onDeleteTag(tg.id);
                                          setConfirmDeleteTagId(null);
                                        }}
                                        className="px-2 py-0.5 rounded bg-red-700 text-white text-[10.5px] cursor-pointer"
                                      >
                                        {t.chat.delete}
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteTagId(null)}
                                        className="px-2 py-0.5 rounded bg-[#EFECE5] dark:bg-[#2A2C29] text-[10.5px] cursor-pointer"
                                      >
                                        {t.chat.cancel}
                                      </button>
                                    </div>
                                  </div>
                                ) : (
                                  <div className="flex items-center justify-between gap-1 min-w-0">
                                    <button
                                      type="button"
                                      onClick={() => toggleTagFilter(tg.id)}
                                      className="flex items-center gap-1.5 min-w-0 flex-1 text-left cursor-pointer"
                                    >
                                      <span
                                        className="w-2 h-2 rounded-full shrink-0"
                                        style={{
                                          backgroundColor: tg.color ?? '#2F5E4E',
                                        }}
                                      />
                                      <span className="truncate text-[#1E1F1C] dark:text-[#ECEAE4]">
                                        {tg.name}
                                      </span>
                                      <span className="text-[10px] text-[#8A8780] font-tabular shrink-0">
                                        ({count})
                                      </span>
                                    </button>
                                    <div className="flex items-center gap-0.5 shrink-0">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setRenamingTagId(tg.id);
                                          setRenameTagDraft(tg.name);
                                        }}
                                        aria-label={org.renameTag}
                                        className="p-1 text-[#7A7770] hover:text-[#1E1F1C] dark:hover:text-white cursor-pointer"
                                      >
                                        <Pencil className="w-3 h-3" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteTagId(tg.id)}
                                        aria-label={org.deleteTag}
                                        className="p-1 text-[#7A7770] hover:text-red-700 dark:hover:text-red-400 cursor-pointer"
                                      >
                                        <Trash2 className="w-3 h-3" />
                                      </button>
                                    </div>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Folder List */}
                  {folders.length === 0 ? (
                    <p className="px-2 py-1 text-xs text-[#8A8780]">
                      {org.noFoldersYet}
                    </p>
                  ) : (
                    <div className="space-y-1">
                      {folders.map((folder) => {
                        const folderActiveThreads =
                          activeThreadsByFolder.get(folder.id) ?? [];
                        const totalInFolder =
                          totalThreadsByFolder.get(folder.id) ?? 0;
                        const isExpanded = expandedFolders[folder.id] ?? false;
                        const isRenaming = renamingFolderId === folder.id;
                        const isDeleting = deletingFolderId === folder.id;
                        const isMenuOpen = folderMenuId === folder.id;

                        return (
                          <div key={folder.id} className="space-y-1 min-w-0">
                            {isRenaming ? (
                              <form
                                onSubmit={(e) => {
                                  e.preventDefault();
                                  onRenameFolder(folder.id, renameFolderDraft);
                                  setRenamingFolderId(null);
                                }}
                                className="flex items-center gap-1 px-1.5 py-1"
                              >
                                <input
                                  type="text"
                                  value={renameFolderDraft}
                                  onChange={(e) =>
                                    setRenameFolderDraft(e.target.value)
                                  }
                                  autoFocus
                                  className="flex-1 min-w-0 px-2 py-1 text-xs rounded bg-white dark:bg-[#232421] border border-[#2F5E4E] text-[#1E1F1C] dark:text-[#ECEAE4] focus:outline-none"
                                />
                                <button
                                  type="submit"
                                  aria-label={t.chat.confirmRenameAria}
                                  className="p-1 text-[#2F5E4E] dark:text-[#78C4A8] cursor-pointer"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                </button>
                              </form>
                            ) : isDeleting ? (
                              <div className="mx-1 p-2 rounded-lg bg-white dark:bg-[#232421] border border-red-200 dark:border-red-900/60 space-y-2 text-[11px]">
                                <p className="text-[#1E1F1C] dark:text-[#ECEAE4] break-words">
                                  {org.deleteFolderPrompt(
                                    folder.name,
                                    totalInFolder
                                  )}
                                </p>
                                {totalInFolder > 0 && (
                                  <select
                                    value={deleteFolderMoveTo}
                                    onChange={(e) =>
                                      setDeleteFolderMoveTo(e.target.value)
                                    }
                                    className="w-full min-w-0 px-2 py-1 rounded bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4]"
                                  >
                                    <option value="">
                                      {org.deleteFolderMoveUngrouped}
                                    </option>
                                    {folders
                                      .filter((other) => other.id !== folder.id)
                                      .map((other) => (
                                        <option key={other.id} value={other.id}>
                                          {org.deleteFolderMoveTarget}:{' '}
                                          {other.name}
                                        </option>
                                      ))}
                                  </select>
                                )}
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onDeleteFolder(
                                        folder.id,
                                        deleteFolderMoveTo || null
                                      );
                                      setDeletingFolderId(null);
                                      setDeleteFolderMoveTo('');
                                    }}
                                    className="px-2 py-1 rounded bg-red-700 text-white font-medium cursor-pointer"
                                  >
                                    {org.deleteFolderConfirmBtn}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setDeletingFolderId(null)}
                                    className="px-2 py-1 rounded bg-[#EFECE5] dark:bg-[#2A2C29] text-[#1E1F1C] dark:text-[#ECEAE4] cursor-pointer"
                                  >
                                    {t.chat.cancel}
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <div className="group flex items-center justify-between gap-1 px-1.5 py-1 rounded-md hover:bg-white/60 dark:hover:bg-white/5 min-w-0">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedFolders((prev) => ({
                                      ...prev,
                                      [folder.id]: !isExpanded,
                                    }))
                                  }
                                  className="flex items-center gap-1.5 min-w-0 flex-1 text-left cursor-pointer"
                                >
                                  {isExpanded ? (
                                    <ChevronDown className="w-3.5 h-3.5 text-[#6E6C66] shrink-0" />
                                  ) : (
                                    <ChevronRight className="w-3.5 h-3.5 text-[#6E6C66] shrink-0" />
                                  )}
                                  {isExpanded ? (
                                    <FolderOpen className="w-3.5 h-3.5 text-[#2F5E4E] dark:text-[#78C4A8] shrink-0" />
                                  ) : (
                                    <Folder className="w-3.5 h-3.5 text-[#2F5E4E] dark:text-[#78C4A8] shrink-0" />
                                  )}
                                  <span className="text-xs font-medium text-[#1E1F1C] dark:text-[#ECEAE4] truncate">
                                    {folder.name}
                                  </span>
                                  <span className="text-[10.5px] text-[#7A7770] dark:text-[#9D9A93] font-tabular shrink-0">
                                    ({folderActiveThreads.length})
                                  </span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() =>
                                    setFolderMenuId((prev) =>
                                      prev === folder.id ? null : folder.id
                                    )
                                  }
                                  aria-label={org.folderOptionsAria}
                                  className="p-1 rounded text-[#6E6C66] dark:text-[#9D9A93] hover:text-[#1E1F1C] dark:hover:text-white cursor-pointer shrink-0"
                                >
                                  <MoreHorizontal className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            )}

                            {isMenuOpen && !isRenaming && !isDeleting && (
                              <div className="mx-2 p-1.5 rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 flex items-center gap-1 text-[11px]">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setFolderMenuId(null);
                                    setRenamingFolderId(folder.id);
                                    setRenameFolderDraft(folder.name);
                                  }}
                                  className="flex items-center gap-1 px-2 py-1 rounded text-[#4F4D47] dark:text-[#C2BEB5] hover:bg-[#EFECE5] dark:hover:bg-white/10 cursor-pointer"
                                >
                                  <Pencil className="w-3 h-3" />
                                  <span>{org.renameFolder}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setFolderMenuId(null);
                                    setDeletingFolderId(folder.id);
                                    setDeleteFolderMoveTo('');
                                  }}
                                  className="flex items-center gap-1 px-2 py-1 rounded text-red-700 dark:text-red-400 hover:bg-red-500/10 cursor-pointer"
                                >
                                  <Trash2 className="w-3 h-3" />
                                  <span>{org.deleteFolder}</span>
                                </button>
                              </div>
                            )}

                            {isExpanded && (
                              <div className="pl-3 space-y-1 border-l border-[#1E1F1C]/8 dark:border-white/10 ml-2.5">
                                {folderActiveThreads.length === 0 ? (
                                  <p className="px-2 py-1 text-[11px] text-[#8A8780]">
                                    {t.chat.noRecentThreads}
                                  </p>
                                ) : (
                                  folderActiveThreads.map((th) =>
                                    renderThreadRow(th, `folder_${folder.id}`)
                                  )
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Older Ungrouped Conversations */}
                {ungroupedPreviousThreads.length > 0 && (
                  <div className="pt-2 border-t border-[#1E1F1C]/8 dark:border-white/10">
                    <button
                      type="button"
                      onClick={() => setShowUngroupedOldList((prev) => !prev)}
                      className="w-full flex items-center justify-between px-2 mb-1 text-[11px] font-medium text-[#6E6C66] dark:text-[#9D9A93] hover:text-[#1E1F1C] dark:hover:text-white cursor-pointer"
                    >
                      <span className="font-tabular">
                        {t.chat.previousHeading(ungroupedPreviousThreads.length)}
                      </span>
                      {showUngroupedOldList ? (
                        <ChevronDown className="w-3 h-3" />
                      ) : (
                        <ChevronRight className="w-3 h-3" />
                      )}
                    </button>
                    {showUngroupedOldList && (
                      <div className="space-y-1">
                        {ungroupedPreviousThreads.map((th) =>
                          renderThreadRow(th, 'prev')
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* Archived Conversations */}
                <div className="pt-2 border-t border-[#1E1F1C]/8 dark:border-white/10">
                  <button
                    type="button"
                    onClick={() => setShowArchivedList((prev) => !prev)}
                    className="w-full flex items-center justify-between px-2 py-1.5 text-[11px] font-medium text-[#6E6C66] dark:text-[#9D9A93] hover:text-[#1E1F1C] dark:hover:text-white cursor-pointer"
                  >
                    <span className="font-tabular">
                      {t.chat.archivedHeading(archivedThreads.length)}
                    </span>
                    <span>{showArchivedList ? t.chat.hide : t.chat.show}</span>
                  </button>
                  {showArchivedList && (
                    <div className="mt-1 space-y-1">
                      {archivedThreads.length === 0 ? (
                        <p className="px-2 py-1 text-xs text-[#8A8780]">
                          {t.chat.noArchivedThreads}
                        </p>
                      ) : (
                        archivedThreads.map((th) =>
                          renderThreadRow(th, 'archived')
                        )
                      )}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </aside>
      )}

      {/* Main Conversation Pane */}
      <div className="flex-1 min-w-0 flex flex-col h-full">
        {/* Header with upper-left < / > Recent Chats toggle & lightweight org pills */}
        <header className="px-3 sm:px-4 py-2.5 sm:py-3 border-b border-[#1E1F1C]/10 dark:border-white/10 bg-[#FAF9F5] dark:bg-[#1C1D1B] shrink-0 space-y-1.5">
          <div className="flex items-center justify-between gap-2 min-w-0">
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <button
                type="button"
                onClick={() => setThreadSidebarOpen((prev) => !prev)}
                title={
                  threadSidebarOpen
                    ? t.chat.collapseRecentSidebar
                    : t.chat.expandRecentSidebar
                }
                aria-label={
                  threadSidebarOpen
                    ? t.chat.collapseRecentSidebar
                    : t.chat.expandRecentSidebar
                }
                aria-expanded={threadSidebarOpen}
                className="p-1.5 rounded-md border border-[#1E1F1C]/10 dark:border-white/12 bg-white dark:bg-[#232421] text-[#4F4D47] dark:text-[#A8A49B] hover:text-[#1E1F1C] dark:hover:text-white hover:bg-[#EFECE5] dark:hover:bg-white/10 transition-colors cursor-pointer shrink-0"
              >
                {threadSidebarOpen ? (
                  <ChevronLeft className="w-4 h-4" />
                ) : (
                  <ChevronRight className="w-4 h-4" />
                )}
              </button>
              <div className="min-w-0 flex-1">
                <h2 className="text-[14px] sm:text-[14.5px] font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] truncate">
                  {t.chat.headerTitle}
                </h2>
                <p className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93] truncate">
                  {activeThread?.title || t.chat.unnamedThread}
                  {activeThread?.isArchived ? t.chat.archivedSuffix : ''}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {activeThread && (
                <button
                  type="button"
                  onClick={() => onToggleStarThread(activeThread.id)}
                  title={
                    activeThread.isStarred
                      ? org.unstarThread
                      : org.starThread
                  }
                  aria-label={
                    activeThread.isStarred
                      ? org.unstarThread
                      : org.starThread
                  }
                  className={`p-1.5 rounded-md hover:bg-[#1E1F1C]/6 dark:hover:bg-white/10 transition-colors cursor-pointer ${
                    activeThread.isStarred
                      ? 'text-[#C28D38]'
                      : 'text-[#4F4D47] dark:text-[#A8A49B]'
                  }`}
                >
                  <Star
                    className={`w-4 h-4 ${
                      activeThread.isStarred ? 'fill-[#C28D38]' : ''
                    }`}
                  />
                </button>
              )}
              {activeThread && onToggleThreadBuddyAccess && (() => {
                const threadAllowed = isResourceAuthorisedForBuddy(
                  activeThread.buddyAccess,
                  activeBuddyId
                );
                return (
                  <button
                    type="button"
                    onClick={() =>
                      onToggleThreadBuddyAccess(activeThread.id, !threadAllowed)
                    }
                    title={
                      threadAllowed
                        ? t.buddyContext.permissions.buddyReadOn
                        : t.buddyContext.permissions.buddyReadOff
                    }
                    aria-label={
                      threadAllowed
                        ? t.buddyContext.permissions.buddyReadOn
                        : t.buddyContext.permissions.buddyReadOff
                    }
                    className={`p-1.5 rounded-md hover:bg-[#1E1F1C]/6 dark:hover:bg-white/10 transition-colors cursor-pointer ${
                      threadAllowed
                        ? 'text-[#2F5E4E] dark:text-[#78C4A8]'
                        : 'text-[#4F4D47] dark:text-[#A8A49B]'
                    }`}
                  >
                    {threadAllowed ? (
                      <Shield className="w-4 h-4" />
                    ) : (
                      <ShieldOff className="w-4 h-4" />
                    )}
                  </button>
                );
              })()}
              <button
                type="button"
                onClick={onCreateThread}
                title={t.chat.newChat}
                aria-label={t.chat.newChat}
                className="p-1.5 rounded-md text-[#4F4D47] dark:text-[#A8A49B] hover:text-[#1E1F1C] dark:hover:text-white hover:bg-[#1E1F1C]/6 dark:hover:bg-white/10 transition-colors cursor-pointer"
              >
                <MessageSquarePlus className="w-4 h-4" />
              </button>
              {activeThread && (
                <button
                  type="button"
                  onClick={() =>
                    onToggleArchiveThread(
                      activeThread.id,
                      !activeThread.isArchived
                    )
                  }
                  title={
                    activeThread.isArchived
                      ? t.chat.unarchiveThread
                      : t.chat.archiveThread
                  }
                  aria-label={
                    activeThread.isArchived
                      ? t.chat.unarchiveThread
                      : t.chat.archiveThread
                  }
                  className="p-1.5 rounded-md text-[#4F4D47] dark:text-[#A8A49B] hover:text-[#2F5E4E] dark:hover:text-[#6BAF96] hover:bg-[#1E1F1C]/6 dark:hover:bg-white/10 transition-colors cursor-pointer"
                >
                  {activeThread.isArchived ? (
                    <ArchiveRestore className="w-4 h-4" />
                  ) : (
                    <Archive className="w-4 h-4" />
                  )}
                </button>
              )}
              <button
                type="button"
                onClick={() => setConfirmClear((prev) => !prev)}
                disabled={!activeThread || activeThread.messages.length === 0}
                title={t.chat.clearMessagesTitle}
                aria-label={t.chat.clearMessagesTitle}
                className="p-1.5 rounded-md text-[#4F4D47] dark:text-[#A8A49B] hover:text-red-700 dark:hover:text-red-400 hover:bg-red-500/8 disabled:opacity-35 transition-colors cursor-pointer"
              >
                <Eraser className="w-4 h-4" />
              </button>
              {isSidebarMode && onCollapseSidebar && (
                <button
                  type="button"
                  onClick={onCollapseSidebar}
                  title={t.chat.collapseRightPanelTitle}
                  aria-label={t.chat.collapseRightPanelTitle}
                  className="p-1.5 rounded-md text-[#4F4D47] dark:text-[#A8A49B] hover:text-[#1E1F1C] dark:hover:text-white hover:bg-[#1E1F1C]/6 dark:hover:bg-white/10 transition-colors cursor-pointer"
                >
                  <PanelRightClose className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {/* Unobtrusive Active Folder & Tag Bar */}
          {activeThread && (
            <div className="flex flex-wrap items-center gap-1.5 min-w-0 relative">
              <button
                type="button"
                onClick={() => {
                  setHeaderFolderMenuOpen((prev) => !prev);
                  setHeaderTagMenuOpen(false);
                }}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#EFECE5] dark:bg-[#232421] hover:bg-[#E5E0D5] dark:hover:bg-[#2D2F2B] text-[11px] text-[#4F4D47] dark:text-[#C2BEB5] cursor-pointer max-w-[170px]"
              >
                <Folder className="w-3 h-3 text-[#2F5E4E] dark:text-[#78C4A8] shrink-0" />
                <span className="truncate">
                  {activeThreadFolder
                    ? activeThreadFolder.name
                    : org.ungroupedFolder}
                </span>
              </button>

              {activeThreadTags.map((tg) => (
                <span
                  key={tg.id}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/12 text-[11px] text-[#1E1F1C] dark:text-[#ECEAE4] max-w-[140px]"
                >
                  <span
                    className="w-1.5 h-1.5 rounded-full shrink-0"
                    style={{ backgroundColor: tg.color ?? '#2F5E4E' }}
                  />
                  <span className="truncate">{tg.name}</span>
                  <button
                    type="button"
                    onClick={() => onToggleThreadTag(activeThread.id, tg.id)}
                    aria-label={`${org.deleteTag}: ${tg.name}`}
                    className="text-[#8A8780] hover:text-red-700 dark:hover:text-red-400 cursor-pointer shrink-0"
                  >
                    <X className="w-2.5 h-2.5" />
                  </button>
                </span>
              ))}

              <button
                type="button"
                onClick={() => {
                  setHeaderTagMenuOpen((prev) => !prev);
                  setHeaderFolderMenuOpen(false);
                }}
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border border-dashed border-[#1E1F1C]/20 dark:border-white/20 text-[10.5px] text-[#6E6C66] dark:text-[#9D9A93] hover:text-[#1E1F1C] dark:hover:text-white cursor-pointer"
              >
                <Plus className="w-2.5 h-2.5" />
                <span>{org.tagsLabel}</span>
              </button>

              {headerFolderMenuOpen && (
                <div className="absolute left-0 top-full mt-1 z-20 w-56 max-w-full p-2 rounded-lg bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/15 shadow-lg space-y-1.5 text-xs">
                  <div className="text-[10.5px] font-semibold text-[#6E6C66] dark:text-[#9D9A93]">
                    {org.moveToFolder}
                  </div>
                  <div className="max-h-40 overflow-y-auto space-y-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        onMoveThreadToFolder(activeThread.id, null);
                        setHeaderFolderMenuOpen(false);
                      }}
                      className={`w-full text-left px-2 py-1 rounded flex items-center justify-between cursor-pointer ${
                        !activeThread.folderId
                          ? 'bg-[#EBF2EF] dark:bg-[#22352E] text-[#2F5E4E] dark:text-[#78C4A8] font-medium'
                          : 'hover:bg-[#FAF9F5] dark:hover:bg-white/5'
                      }`}
                    >
                      <span className="truncate">{org.ungroupedFolder}</span>
                      {!activeThread.folderId && <Check className="w-3 h-3" />}
                    </button>
                    {folders.map((f) => {
                      const active = activeThread.folderId === f.id;
                      return (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => {
                            onMoveThreadToFolder(activeThread.id, f.id);
                            setHeaderFolderMenuOpen(false);
                          }}
                          className={`w-full text-left px-2 py-1 rounded flex items-center justify-between gap-1 cursor-pointer ${
                            active
                              ? 'bg-[#EBF2EF] dark:bg-[#22352E] text-[#2F5E4E] dark:text-[#78C4A8] font-medium'
                              : 'hover:bg-[#FAF9F5] dark:hover:bg-white/5'
                          }`}
                        >
                          <span className="truncate">{f.name}</span>
                          {active && <Check className="w-3 h-3 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {headerTagMenuOpen && (
                <div className="absolute left-0 top-full mt-1 z-20 w-60 max-w-full p-2 rounded-lg bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/15 shadow-lg space-y-2 text-xs">
                  <div className="text-[10.5px] font-semibold text-[#6E6C66] dark:text-[#9D9A93]">
                    {org.tagsLabel}
                  </div>
                  {tags.length > 0 && (
                    <div className="flex flex-wrap gap-1 max-h-32 overflow-y-auto">
                      {tags.map((tg) => {
                        const selected = (activeThread.tagIds ?? []).includes(
                          tg.id
                        );
                        return (
                          <button
                            key={tg.id}
                            type="button"
                            onClick={() =>
                              onToggleThreadTag(activeThread.id, tg.id)
                            }
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] border cursor-pointer max-w-full ${
                              selected
                                ? 'bg-[#2F5E4E] text-white border-[#2F5E4E]'
                                : 'bg-[#FAF9F5] dark:bg-[#171816] text-[#4F4D47] dark:text-[#C2BEB5] border-[#1E1F1C]/12 dark:border-white/12'
                            }`}
                          >
                            <span className="truncate">{tg.name}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const created = onCreateTag(headerTagDraft);
                      if (created) {
                        if (!(activeThread.tagIds ?? []).includes(created.id)) {
                          onToggleThreadTag(activeThread.id, created.id);
                        }
                        setHeaderTagDraft('');
                      }
                    }}
                    className="flex items-center gap-1"
                  >
                    <input
                      type="text"
                      value={headerTagDraft}
                      onChange={(e) => setHeaderTagDraft(e.target.value)}
                      placeholder={org.addTagPlaceholder}
                      className="flex-1 min-w-0 px-2 py-1 text-[11px] rounded bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4] focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="px-2 py-1 text-[11px] font-medium rounded bg-[#2F5E4E] text-white cursor-pointer shrink-0"
                    >
                      {org.addTagBtn}
                    </button>
                  </form>
                </div>
              )}
            </div>
          )}
        </header>

        {/* Connection Mode & Authorised External Context Banner */}
        <div className="px-3 sm:px-4 py-2 bg-[#EFECE5] dark:bg-[#232421] border-b border-[#1E1F1C]/8 dark:border-white/10 text-[11.5px] text-[#4F4D47] dark:text-[#C2BEB5] flex flex-wrap items-center justify-between gap-2 shrink-0 min-w-0">
          {connectionMode === 'connected' ? (
            <span className="min-w-0 wrap-anywhere">
              <strong className="font-semibold text-[#2F5E4E] dark:text-[#6BAF96]">
                {t.chat.modeConnectedLabel}
              </strong>
              {t.chat.modeConnectedDesc(connectedModelLabel || '')}
            </span>
          ) : (
            <span className="min-w-0 wrap-anywhere">
              <strong className="font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                {t.chat.modeMockLabel}
              </strong>
              {t.chat.modeMockDesc}
            </span>
          )}

          <span className="flex items-center gap-1 text-[11px] text-[#6E6C66] dark:text-[#9D9A93] font-tabular">
            <Shield className="w-3 h-3 shrink-0" />
            <span>
              {workspaceCounts
                ? t.buddyContext.permissions.workspaceContextBadge(
                    workspaceCounts.messySpaceItems,
                    workspaceCounts.creativeCanvases,
                    workspaceCounts.archiveMessages
                  )
                : t.chat.authorisedArchiveBadge(
                    authorisedArchiveSummary.authorisedRecordCount,
                    authorisedArchiveSummary.authorisedMessageCount
                  )}
            </span>
          </span>
        </div>

        {/* Offline Notice for Connected AI */}
        {!isOnline && connectionMode === 'connected' && (
          <div className="flex items-start gap-2 px-3 sm:px-4 py-2 bg-amber-50 dark:bg-amber-950/45 border-b border-amber-200 dark:border-amber-900/70 text-[11.5px] text-amber-950 dark:text-amber-200 shrink-0 min-w-0">
            <WifiOff className="w-3.5 h-3.5 mt-0.5 shrink-0" />
            <span className="min-w-0 flex-1 wrap-anywhere">
              {isLocalBuddyModel
                ? t.chat.localAiOfflineNote(connectedModelLabel || '')
                : t.chat.cloudOfflineBanner(connectedModelLabel || '')}
            </span>
          </div>
        )}

        {/* Archived Thread Notice */}
        {activeThread?.isArchived && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 bg-[#FAF5E8] dark:bg-[#2A261C] border-b border-[#D8CCA8] dark:border-[#635634] text-xs text-[#6B5426] dark:text-[#E2C88A] shrink-0">
            <span>{t.chat.archivedBanner}</span>
            <button
              type="button"
              onClick={() => onToggleArchiveThread(activeThread.id, false)}
              className="px-2.5 py-1 rounded bg-[#2F5E4E] text-white text-xs cursor-pointer"
            >
              {t.chat.unarchiveAction}
            </button>
          </div>
        )}

        {/* Inline Clear Confirmation */}
        {confirmClear && activeThread && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 bg-red-50 dark:bg-red-950/50 border-b border-red-200 dark:border-red-900 text-xs text-red-900 dark:text-red-200 shrink-0">
            <span>{t.chat.confirmClearPrompt}</span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  onClearThreadMessages(activeThread.id);
                  setConfirmClear(false);
                }}
                className="px-2.5 py-1 rounded bg-red-700 text-white hover:bg-red-800 cursor-pointer"
              >
                {t.chat.confirmClearBtn}
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="px-2 py-1 rounded bg-white dark:bg-[#272926] border border-red-200 dark:border-red-800 text-red-800 dark:text-red-200 cursor-pointer"
              >
                {t.chat.cancel}
              </button>
            </div>
          </div>
        )}

        {/* Message Stream */}
        <div className="flex-1 min-h-0 overflow-y-auto px-3 sm:px-4 py-4 space-y-4">
          {!activeThread || activeThread.messages.length === 0 ? (
            <div className="max-w-md mx-auto mt-8 rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/8 dark:border-white/10 p-5 text-center">
              <p className="text-sm font-medium text-[#1E1F1C] dark:text-[#ECEAE4]">
                {t.chat.emptyTitle}
              </p>
              <p className="text-xs text-[#6E6C66] dark:text-[#9D9A93] leading-relaxed mt-2">
                {t.chat.emptyDesc}
              </p>
            </div>
          ) : (
            activeThread.messages.map((msg: ChatMessage) => {
              const isUser = msg.role === 'user';
              const isConnectedMsg = msg.responseMode === 'connected';
              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`flex flex-wrap items-center gap-1.5 text-[11px] text-[#7A7770] dark:text-[#9D9A93] mb-1 px-1 ${
                      isUser ? 'justify-end' : 'justify-start'
                    }`}
                  >
                    <span>
                      {isUser
                        ? t.chat.senderUser
                        : isConnectedMsg
                          ? t.chat.senderConnectedAi(msg.modelLabel ?? '')
                          : t.chat.senderMockBuddy}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-tabular">
                      {formatRelativeOrDate(msg.createdAt, language)}
                    </span>
                    {msg.content && (
                      <button
                        type="button"
                        onClick={() => void handleCopyMessage(msg.id, msg.content)}
                        aria-label={buddyUiCopy.copyAria}
                        title={
                          copiedMsgId === msg.id
                            ? buddyUiCopy.copied
                            : copyFailedMsgId === msg.id
                              ? buddyUiCopy.copyFailed
                              : buddyUiCopy.copy
                        }
                        className="inline-flex items-center gap-1 ml-1 px-1.5 py-0.5 rounded text-[10.5px] text-[#6E6C66] dark:text-[#9D9A93] hover:text-[#1E1F1C] dark:hover:text-white hover:bg-[#EFECE5] dark:hover:bg-white/10 transition-colors cursor-pointer"
                      >
                        {copiedMsgId === msg.id ? (
                          <Check className="w-3 h-3 text-[#2F5E4E] dark:text-[#78C4A8]" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                        <span>
                          {copiedMsgId === msg.id
                            ? buddyUiCopy.copied
                            : copyFailedMsgId === msg.id
                              ? buddyUiCopy.copyFailed
                              : buddyUiCopy.copy}
                        </span>
                      </button>
                    )}
                  </div>

                  {msg.attachments && msg.attachments.length > 0 && (
                    <div
                      className={`flex flex-wrap gap-2 mb-1.5 ${
                        isUser ? 'justify-end' : 'justify-start'
                      }`}
                    >
                      {msg.attachments.map((att) => (
                        <AttachmentThumb key={att.id} attachment={att} />
                      ))}
                    </div>
                  )}

                  {msg.content && (
                    <div
                      className={`max-w-[92%] sm:max-w-[88%] rounded-xl px-3.5 py-2.5 min-w-0 ${
                        isUser
                          ? 'bg-[#2F5E4E] text-white'
                          : msg.isError
                            ? 'bg-amber-50 dark:bg-amber-950/35 border border-amber-300 dark:border-amber-800 text-amber-950 dark:text-amber-100'
                            : 'bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 text-[#1E1F1C] dark:text-[#ECEAE4]'
                      }`}
                    >
                      {msg.isError && (
                        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-800 dark:text-amber-300 mb-1">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {(msg.errorCategory &&
                              buddyUiCopy.errorBadges[msg.errorCategory]) ||
                              buddyUiCopy.errorBadge}
                          </span>
                        </div>
                      )}
                      <ReadableMessageBody content={msg.content} inverted={isUser} />
                      {msg.isError && msg.diagnosticSummary && (
                        <details className="mt-2 pt-1.5 border-t border-amber-300/60 dark:border-amber-800/70 text-[10.5px] text-amber-900/90 dark:text-amber-200/90">
                          <summary className="cursor-pointer select-none font-medium">
                            {buddyUiCopy.diagToggle}
                          </summary>
                          <div className="mt-1 font-mono break-all text-[10px] opacity-90">
                            {msg.diagnosticSummary}
                          </div>
                        </details>
                      )}
                    </div>
                  )}

                  {!isUser && msg.isError && onRetryOfflineMessage && activeThread && (
                    <div className="flex items-center gap-2 mt-1.5 px-1 text-[11px]">
                      <button
                        type="button"
                        disabled={isSending}
                        onClick={() =>
                          onRetryOfflineMessage(activeThread.id, msg.id)
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-amber-100 dark:bg-amber-900/50 hover:bg-amber-200 dark:hover:bg-amber-800/60 text-amber-950 dark:text-amber-100 font-medium disabled:opacity-50 cursor-pointer"
                      >
                        <RotateCw className="w-3 h-3" />
                        <span>{t.chat.retryMessageBtn}</span>
                      </button>
                    </div>
                  )}

                  {isUser &&
                    (msg.deliveryStatus === 'queued_offline' ||
                      msg.deliveryStatus === 'failed_offline') && (
                    <div className="flex items-center gap-2 mt-1 px-1 text-[11px] text-amber-800 dark:text-amber-300">
                      <span>
                        {msg.deliveryStatus === 'queued_offline'
                          ? t.chat.queuedOfflineTag
                          : buddyUiCopy.errorBadge}
                      </span>
                      {onRetryOfflineMessage && activeThread && (
                        <button
                          type="button"
                          disabled={isSending}
                          onClick={() =>
                            onRetryOfflineMessage(activeThread.id, msg.id)
                          }
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-900/50 hover:bg-amber-200 dark:hover:bg-amber-800/60 text-amber-950 dark:text-amber-100 font-medium disabled:opacity-50 cursor-pointer"
                        >
                          <RotateCw className="w-3 h-3" />
                          <span>{t.chat.retryMessageBtn}</span>
                        </button>
                      )}
                    </div>
                  )}

                  {!isUser &&
                    msg.retrievedSources &&
                    msg.retrievedSources.length > 0 && (() => {
                      const sourcesOpen = Boolean(expandedSourcesByMsg[msg.id]);
                      const labelForSourceType = (st: BuddyContextSourceType) => {
                        if (st === 'messy_space_item') {
                          return t.buddyContext.permissions.tabMessySpace;
                        }
                        if (st === 'creative_canvas') {
                          return t.buddyContext.permissions.tabCreativeCanvas;
                        }
                        if (
                          st === 'archive_record' ||
                          st === 'external_import'
                        ) {
                          return t.buddyContext.permissions.tabArchive;
                        }
                        return t.chat.headerTitle;
                      };
                      return (
                        <div className="mt-1.5 max-w-[92%] sm:max-w-[88%] text-[11px] text-[#5D5B55] dark:text-[#A8A49B] min-w-0">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedSourcesByMsg((prev) => ({
                                ...prev,
                                [msg.id]: !sourcesOpen,
                              }))
                            }
                            aria-expanded={sourcesOpen}
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-[#EFECE5] dark:hover:bg-white/10 text-[#2F5E4E] dark:text-[#78C4A8] font-medium cursor-pointer font-tabular"
                          >
                            <ChevronDown
                              className={`w-3 h-3 transition-transform ${
                                sourcesOpen ? 'rotate-180' : ''
                              }`}
                            />
                            <span>
                              {t.buddyContext.permissions.sourcesUsedToggle(
                                msg.retrievedSources.length
                              )}
                            </span>
                          </button>

                          {sourcesOpen && (
                            <div className="mt-1 pt-1 border-t border-[#1E1F1C]/10 dark:border-white/10 divide-y divide-[#1E1F1C]/8 dark:divide-white/8">
                              {msg.retrievedSources.map((src, idx) => (
                                <div
                                  key={`${src.sourceId}_${idx}`}
                                  className="py-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 min-w-0"
                                >
                                  <span className="font-medium text-[#1E1F1C] dark:text-[#ECEAE4] wrap-anywhere">
                                    {src.title}
                                  </span>
                                  <span aria-hidden="true">·</span>
                                  <span>{labelForSourceType(src.sourceType)}</span>
                                  <span aria-hidden="true">·</span>
                                  <span
                                    className={
                                      src.contentStatus === 'outdated' ||
                                      src.contentStatus === 'incorrect'
                                        ? 'text-amber-800 dark:text-amber-300 font-medium'
                                        : ''
                                    }
                                  >
                                    {t.buddyContext.contentStatuses[src.contentStatus]}
                                  </span>
                                  {src.matchedAnnotationCount > 0 && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span className="font-tabular">
                                        {t.buddyContext.permissions.annotationsCountBadge(
                                          src.matchedAnnotationCount
                                        )}
                                      </span>
                                    </>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })()}

                  {activeThread && onSaveAnnotation && onDeleteAnnotation && (
                    <div
                      className={`w-full max-w-[92%] sm:max-w-[88%] min-w-0 ${
                        isUser ? 'self-end' : 'self-start'
                      }`}
                    >
                      <MessageAnnotationsBlock
                        targetKind="chat_message"
                        containerId={activeThread.id}
                        messageId={msg.id}
                        parentMessageAuthorised={true}
                        annotations={messageAnnotations}
                        aiConnections={aiConnections}
                        onSaveAnnotation={onSaveAnnotation}
                        onDeleteAnnotation={onDeleteAnnotation}
                        compact
                      />
                    </div>
                  )}
                </div>
              );
            })
          )}
          {isSending && (() => {
            const stageKey = activeRequestProgress?.stage;
            const stageLabel =
              (stageKey && buddyUiCopy.stages[stageKey]) || buddyUiCopy.waitingForModel;
            const modelDisplay =
              activeRequestProgress?.modelLabel || connectedModelLabel;
            const partialText = activeRequestProgress?.partialText;
            return (
              <div
                role="status"
                aria-live="polite"
                className="flex flex-col items-start gap-1.5 max-w-[92%] sm:max-w-[88%]"
              >
                <div className="flex flex-wrap items-center gap-2 rounded-xl px-3.5 py-2.5 bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 text-[12.5px] text-[#4F4D47] dark:text-[#C2BEB5]">
                  <Loader2 className="w-3.5 h-3.5 text-[#2F5E4E] dark:text-[#78C4A8] animate-spin shrink-0" />
                  <span className="wrap-anywhere">
                    {connectionMode === 'connected' && modelDisplay
                      ? `${stageLabel} (${modelDisplay})`
                      : stageLabel}
                  </span>
                  {elapsedSecs > 0 && (
                    <span className="text-[11px] text-[#7A7770] dark:text-[#9D9A93] font-tabular">
                      {elapsedSecs}s
                    </span>
                  )}
                  {onCancelRequest && stopTargetThreadId && (
                    <button
                      type="button"
                      data-testid="buddy-status-stop-btn"
                      aria-label={buddyUiCopy.stopAria}
                      onClick={() => onCancelRequest(stopTargetThreadId)}
                      className="inline-flex items-center gap-1 ml-1 px-2.5 py-1 rounded-md bg-red-700 hover:bg-red-800 dark:bg-red-600 dark:hover:bg-red-500 text-white text-[11px] font-medium cursor-pointer shrink-0 transition-colors"
                    >
                      <Square className="w-2.5 h-2.5 fill-current" />
                      <span>{buddyUiCopy.stopBtn}</span>
                    </button>
                  )}
                </div>
                {partialText && (
                  <div className="w-full rounded-xl px-3.5 py-2.5 bg-white dark:bg-[#232421] border border-[#2F5E4E]/20 dark:border-[#78C4A8]/25 text-[#1E1F1C] dark:text-[#ECEAE4]">
                    <ReadableMessageBody content={partialText} />
                  </div>
                )}
                {connectionMode === 'connected' && isLocalBuddyModel && !partialText && (
                  <div className="flex flex-col gap-0.5 px-1 text-[10.5px] text-[#7A7770] dark:text-[#9D9A93]">
                    <span>
                      {stageKey === 'model_loading' || activeRequestProgress?.isColdStart
                        ? buddyUiCopy.coldStartHint
                        : stageKey === 'awaiting_first_response'
                          ? buddyUiCopy.awaitingFirstResponseHint
                          : buddyUiCopy.waitingHintLocal}
                    </span>
                    {(activeRequestProgress?.otherLoadedCount ?? 0) > 0 && (
                      <span className="text-amber-700 dark:text-amber-300/90">
                        {buddyUiCopy.otherModelLoadedHint(
                          activeRequestProgress!.otherLoadedCount!
                        )}
                      </span>
                    )}
                  </div>
                )}
              </div>
            );
          })()}
          <div ref={messageEndRef} />
        </div>

        {/* Composer Area */}
        <div className="p-3 border-t border-[#1E1F1C]/10 dark:border-white/10 bg-white dark:bg-[#232421] shrink-0">
          {pendingAttachments.length > 0 && (
            <div className="flex flex-wrap gap-2 mb-2.5 pb-2 border-b border-[#1E1F1C]/8 dark:border-white/10">
              {pendingAttachments.map((att) => (
                <div
                  key={att.id}
                  className="relative flex items-center gap-1.5 pl-2 pr-6 py-1 rounded-md bg-[#F6F5F0] dark:bg-[#1C1D1B] border border-[#1E1F1C]/10 dark:border-white/12 text-xs text-[#2A2B27] dark:text-[#ECEAE4] max-w-[180px]"
                >
                  {att.kind === 'image' ? (
                    <ImageIcon className="w-3.5 h-3.5 text-[#4C6473] shrink-0" />
                  ) : (
                    <FileText className="w-3.5 h-3.5 text-[#2F5E4E] shrink-0" />
                  )}
                  <span className="truncate">{att.name}</span>
                  <button
                    type="button"
                    onClick={() =>
                      setPendingAttachments((prev) =>
                        prev.filter((x) => x.id !== att.id)
                      )
                    }
                    aria-label={t.chat.removeAttachmentAria(att.name)}
                    className="absolute right-1 top-1/2 -translate-y-1/2 p-0.5 text-[#6E6C66] dark:text-[#9D9A93] hover:text-[#1E1F1C] dark:hover:text-white cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <textarea
            rows={isMobileViewport ? 2 : 3}
            value={inputValue}
            disabled={Boolean(activeThread?.isArchived)}
            onChange={(e) => setInputValue(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={
              activeThread?.isArchived
                ? t.chat.inputArchivedPlaceholder
                : t.chat.inputPlaceholder
            }
            aria-label={t.chat.inputAria}
            className="w-full resize-none text-[13.5px] leading-relaxed bg-transparent text-[#1E1F1C] dark:text-[#ECEAE4] placeholder:text-[#8A8780] dark:placeholder:text-[#78756E] focus:outline-none disabled:opacity-50"
          />

          <div className="flex items-center justify-between gap-2 pt-2 mt-1 border-t border-[#1E1F1C]/6 dark:border-white/8">
            <button
              type="button"
              disabled={Boolean(activeThread?.isArchived)}
              onClick={() => fileInputRef.current?.click()}
              className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-[#4F4D47] dark:text-[#C2BEB5] hover:text-[#1E1F1C] dark:hover:text-white hover:bg-[#F6F5F0] dark:hover:bg-white/8 rounded-md transition-colors disabled:opacity-40 cursor-pointer"
            >
              <Paperclip className="w-3.5 h-3.5" />
              <span>{t.chat.attachFilesBtn}</span>
            </button>

            {isSending && onCancelRequest && stopTargetThreadId ? (
              <button
                type="button"
                data-testid="buddy-stop-btn"
                aria-label={buddyUiCopy.stopAria}
                onClick={() => onCancelRequest(stopTargetThreadId)}
                className="flex items-center gap-1.5 px-3.5 py-1.5 min-h-[34px] text-xs font-medium rounded-md bg-red-700 hover:bg-red-800 dark:bg-red-600 dark:hover:bg-red-500 text-white shadow-xs transition-colors cursor-pointer shrink-0"
              >
                <Square className="w-3 h-3 fill-current shrink-0" />
                <span>{buddyUiCopy.stopBtn}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSend}
                disabled={
                  Boolean(activeThread?.isArchived) ||
                  isSending ||
                  (!inputValue.trim() && pendingAttachments.length === 0)
                }
                className="flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md bg-[#2F5E4E] text-white hover:bg-[#264D40] disabled:opacity-40 transition-colors cursor-pointer"
              >
                {isSending ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>{buddyUiCopy.sendingBtn}</span>
                  </>
                ) : (
                  <>
                    <span>{t.chat.sendBtn}</span>
                    <Send className="w-3.5 h-3.5" />
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
