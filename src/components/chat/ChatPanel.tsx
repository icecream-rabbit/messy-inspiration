import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  Check,
  Eraser,
  FileText,
  Image as ImageIcon,
  MessageSquarePlus,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  Pencil,
  Paperclip,
  Search,
  Send,
  Shield,
  Trash2,
  X,
} from 'lucide-react';
import { ChatAttachment, ChatMessage, ChatThread } from '../../types/models';
import { formatFileSize, formatRelativeOrDate } from '../../utils/formatters';

interface ChatPanelProps {
  threads: ChatThread[];
  activeThreadId: string;
  onSelectThread: (id: string) => void;
  onCreateThread: () => void;
  onRenameThread: (id: string, newTitle: string) => void;
  onToggleArchiveThread: (id: string, archive: boolean) => void;
  onDeleteThread: (id: string) => void;
  onSendMessage: (
    threadId: string,
    text: string,
    attachments: ChatAttachment[]
  ) => void;
  onClearThreadMessages: (threadId: string) => void;
  connectionMode: 'mock' | 'connected';
  connectedModelLabel?: string;
  authorisedArchiveSummary: {
    authorisedRecordCount: number;
    authorisedMessageCount: number;
  };
  prefillPrompt?: string;
  onConsumePrefill?: () => void;
  /** True when rendered inside the collapsible right-hand column */
  isSidebarMode?: boolean;
  onCollapseSidebar?: () => void;
}

const AttachmentThumb: React.FC<{ attachment: ChatAttachment }> = ({ attachment }) => {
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
      <div className="rounded-lg overflow-hidden border border-[#1E1F1C]/12 dark:border-white/15 bg-white dark:bg-[#232421] max-w-[200px]">
        <img
          src={url}
          alt={attachment.name}
          referrerPolicy="no-referrer"
          className="max-h-36 w-full object-cover"
        />
        <div className="px-2 py-1 text-[11px] text-[#5D5B55] dark:text-[#A8A49B] truncate">
          {attachment.name}
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg border border-[#1E1F1C]/12 dark:border-white/15 bg-white dark:bg-[#232421] text-xs text-[#2A2B27] dark:text-[#ECEAE4] max-w-[220px]">
      <FileText className="w-3.5 h-3.5 text-[#2F5E4E] dark:text-[#6BAF96] shrink-0" />
      <span className="truncate">{attachment.name}</span>
      <span className="text-[10px] text-[#7A7770] dark:text-[#9D9A93] shrink-0 font-tabular">
        {formatFileSize(attachment.size)}
      </span>
    </div>
  );
};

export const ChatPanel: React.FC<ChatPanelProps> = ({
  threads,
  activeThreadId,
  onSelectThread,
  onCreateThread,
  onRenameThread,
  onToggleArchiveThread,
  onDeleteThread,
  onSendMessage,
  onClearThreadMessages,
  connectionMode,
  connectedModelLabel,
  authorisedArchiveSummary,
  prefillPrompt,
  onConsumePrefill,
  isSidebarMode = false,
  onCollapseSidebar,
}) => {
  const [inputValue, setInputValue] = useState('');
  const [pendingAttachments, setPendingAttachments] = useState<ChatAttachment[]>([]);
  const [threadSidebarOpen, setThreadSidebarOpen] = useState(!isSidebarMode);
  const [threadSearch, setThreadSearch] = useState('');
  const [showArchivedList, setShowArchivedList] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const messageEndRef = useRef<HTMLDivElement>(null);

  const activeThread =
    threads.find((t) => t.id === activeThreadId) ?? threads[0] ?? null;

  useEffect(() => {
    if (prefillPrompt && prefillPrompt.trim().length > 0) {
      setInputValue((prev) => (prev ? `${prev}\n\n${prefillPrompt}` : prefillPrompt));
      onConsumePrefill?.();
    }
  }, [prefillPrompt, onConsumePrefill]);

  useEffect(() => {
    messageEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeThread?.messages.length]);

  const { recentThreads, previousThreads, archivedThreads } = useMemo(() => {
    const q = threadSearch.trim().toLowerCase();
    const matches = threads.filter((t) => {
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        t.messages.some((m) => m.content.toLowerCase().includes(q))
      );
    });

    const active = matches.filter((t) => !t.isArchived);
    const archived = matches.filter((t) => Boolean(t.isArchived));
    const sevenDaysAgo = Date.now() - 86400000 * 7;

    return {
      recentThreads: active.filter((t) => t.updatedAt >= sevenDaysAgo),
      previousThreads: active.filter((t) => t.updatedAt < sevenDaysAgo),
      archivedThreads: archived,
    };
  }, [threads, threadSearch]);

  const handleAttachFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;

    const added: ChatAttachment[] = [];
    for (const file of Array.from(fileList)) {
      const isImage = file.type.startsWith('image/');
      let textExcerpt: string | undefined;
      if (!isImage && (file.type.startsWith('text/') || /\.(txt|md|json)$/i.test(file.name))) {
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
    if (!activeThread || activeThread.isArchived) return;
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

  const renderThreadRow = (thread: ChatThread) => {
    const isCurrent = thread.id === activeThread?.id;
    const isRenaming = renamingId === thread.id;
    const isConfirmingDel = confirmDeleteId === thread.id;

    return (
      <div
        key={thread.id}
        className={`group rounded-lg px-2.5 py-2 transition-colors ${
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
              aria-label="重新命名對話"
              className="flex-1 min-w-0 px-2 py-1 text-xs rounded bg-[#FAF9F5] dark:bg-[#1A1B19] border border-[#2F5E4E] text-[#1E1F1C] dark:text-[#ECEAE4] focus:outline-none"
            />
            <button
              type="submit"
              aria-label="確認重新命名"
              className="p-1 text-[#2F5E4E] dark:text-[#6BAF96] cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
            </button>
          </form>
        ) : isConfirmingDel ? (
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="text-red-700 dark:text-red-400 truncate">確定刪除？</span>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => {
                  onDeleteThread(thread.id);
                  setConfirmDeleteId(null);
                }}
                className="px-2 py-0.5 rounded bg-red-700 text-white cursor-pointer"
              >
                刪除
              </button>
              <button
                type="button"
                onClick={() => setConfirmDeleteId(null)}
                className="px-2 py-0.5 rounded bg-[#EFECE5] dark:bg-[#323430] text-[#1E1F1C] dark:text-[#ECEAE4] cursor-pointer"
              >
                取消
              </button>
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-1.5">
            <button
              type="button"
              onClick={() => {
                onSelectThread(thread.id);
                if (isSidebarMode) setThreadSidebarOpen(false);
              }}
              className="flex-1 min-w-0 text-left cursor-pointer"
            >
              <div className="text-xs font-medium text-[#1E1F1C] dark:text-[#ECEAE4] truncate">
                {thread.title}
              </div>
              <div className="text-[10.5px] text-[#7A7770] dark:text-[#9D9A93] mt-0.5 font-tabular">
                {thread.messages.length} 則 · {formatRelativeOrDate(thread.updatedAt)}
              </div>
            </button>

            <div className="flex items-center gap-0.5 opacity-80 group-hover:opacity-100 shrink-0">
              <button
                type="button"
                onClick={() => startRename(thread)}
                title="重新命名對話"
                aria-label="重新命名對話"
                className="p-1 rounded text-[#6E6C66] dark:text-[#9D9A93] hover:text-[#1E1F1C] dark:hover:text-white hover:bg-[#1E1F1C]/6 dark:hover:bg-white/10 cursor-pointer"
              >
                <Pencil className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => onToggleArchiveThread(thread.id, !thread.isArchived)}
                title={thread.isArchived ? '解除封存' : '封存對話'}
                aria-label={thread.isArchived ? '解除封存' : '封存對話'}
                className="p-1 rounded text-[#6E6C66] dark:text-[#9D9A93] hover:text-[#2F5E4E] dark:hover:text-[#6BAF96] hover:bg-[#1E1F1C]/6 dark:hover:bg-white/10 cursor-pointer"
              >
                {thread.isArchived ? (
                  <ArchiveRestore className="w-3 h-3" />
                ) : (
                  <Archive className="w-3 h-3" />
                )}
              </button>
              {threads.length > 1 && (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteId(thread.id)}
                  title="刪除對話"
                  aria-label="刪除對話"
                  className="p-1 rounded text-[#6E6C66] dark:text-[#9D9A93] hover:text-red-700 dark:hover:text-red-400 hover:bg-red-500/10 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <section
      aria-label="Chat with buddies 創作夥伴聊天"
      className="flex h-full min-w-0 bg-[#FAF9F5] dark:bg-[#1C1D1B] relative"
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

      {/* Persistent ChatGPT-Style Conversation Sidebar */}
      {threadSidebarOpen && (
        <aside
          aria-label="對話列表側邊欄"
          className={`${
            isSidebarMode
              ? 'absolute inset-y-0 left-0 z-30 w-[260px] shadow-xl'
              : 'w-[252px] shrink-0'
          } flex flex-col bg-[#F2EFE8] dark:bg-[#171816] border-r border-[#1E1F1C]/10 dark:border-white/10`}
        >
          <div className="p-3 border-b border-[#1E1F1C]/8 dark:border-white/10 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  onCreateThread();
                  if (isSidebarMode) setThreadSidebarOpen(false);
                }}
                className="flex-1 flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-[#2F5E4E] hover:bg-[#264D40] text-white transition-colors cursor-pointer"
              >
                <MessageSquarePlus className="w-3.5 h-3.5" />
                <span>新增對話</span>
              </button>
              <button
                type="button"
                onClick={() => setThreadSidebarOpen(false)}
                title="收合對話列表"
                aria-label="收合對話列表"
                className="p-1.5 rounded-md text-[#5D5B55] dark:text-[#A8A49B] hover:bg-[#1E1F1C]/6 dark:hover:bg-white/10 cursor-pointer"
              >
                <PanelLeftClose className="w-4 h-4" />
              </button>
            </div>

            <div className="relative flex items-center">
              <Search className="w-3.5 h-3.5 text-[#6E6C66] dark:text-[#9D9A93] absolute left-2.5 pointer-events-none" />
              <input
                type="text"
                value={threadSearch}
                onChange={(e) => setThreadSearch(e.target.value)}
                placeholder="搜尋夥伴對話紀錄⋯"
                aria-label="搜尋夥伴對話紀錄"
                className="w-full pl-8 pr-3 py-1.5 text-xs rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4] placeholder:text-[#8A8780] focus:outline-none focus:border-[#2F5E4E]"
              />
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto p-2.5 space-y-4">
            {/* Recent Chats */}
            <div>
              <div className="px-2 mb-1 text-[11px] font-medium text-[#6E6C66] dark:text-[#9D9A93]">
                最近對話（{recentThreads.length}）
              </div>
              {recentThreads.length === 0 ? (
                <p className="px-2 py-1.5 text-xs text-[#8A8780] dark:text-[#78756E]">
                  沒有近七天對話
                </p>
              ) : (
                <div className="space-y-1">{recentThreads.map(renderThreadRow)}</div>
              )}
            </div>

            {/* Previous Conversations */}
            {previousThreads.length > 0 && (
              <div>
                <div className="px-2 mb-1 text-[11px] font-medium text-[#6E6C66] dark:text-[#9D9A93]">
                  較早對話（{previousThreads.length}）
                </div>
                <div className="space-y-1">{previousThreads.map(renderThreadRow)}</div>
              </div>
            )}

            {/* Archived Conversations */}
            <div className="pt-2 border-t border-[#1E1F1C]/8 dark:border-white/10">
              <button
                type="button"
                onClick={() => setShowArchivedList((prev) => !prev)}
                className="w-full flex items-center justify-between px-2 py-1 text-[11px] font-medium text-[#6E6C66] dark:text-[#9D9A93] hover:text-[#1E1F1C] dark:hover:text-white cursor-pointer"
              >
                <span>已封存對話（{archivedThreads.length}）</span>
                <span>{showArchivedList ? '隱藏' : '展開'}</span>
              </button>
              {showArchivedList && (
                <div className="mt-1 space-y-1">
                  {archivedThreads.length === 0 ? (
                    <p className="px-2 py-1 text-xs text-[#8A8780]">尚無封存對話</p>
                  ) : (
                    archivedThreads.map(renderThreadRow)
                  )}
                </div>
              )}
            </div>
          </div>
        </aside>
      )}

      {/* Main Conversation Pane */}
      <div className="flex-1 min-w-0 flex flex-col h-full">
        {/* Header */}
        <header className="flex items-center justify-between gap-2 px-4 py-3 border-b border-[#1E1F1C]/10 dark:border-white/10 bg-[#FAF9F5] dark:bg-[#1C1D1B] shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            {!threadSidebarOpen && (
              <button
                type="button"
                onClick={() => setThreadSidebarOpen(true)}
                title="展開對話列表"
                aria-label="展開對話列表"
                className="p-1.5 rounded-md text-[#4F4D47] dark:text-[#A8A49B] hover:text-[#1E1F1C] dark:hover:text-white hover:bg-[#1E1F1C]/6 dark:hover:bg-white/10 cursor-pointer shrink-0"
              >
                <PanelLeftOpen className="w-4 h-4" />
              </button>
            )}
            <div className="min-w-0">
              <h2 className="text-[14.5px] font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] truncate">
                Chat with buddies
              </h2>
              <p className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93] truncate">
                {activeThread?.title || '未命名對話'}
                {activeThread?.isArchived ? '（已封存）' : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={onCreateThread}
              title="新增對話"
              aria-label="新增對話"
              className="p-1.5 rounded-md text-[#4F4D47] dark:text-[#A8A49B] hover:text-[#1E1F1C] dark:hover:text-white hover:bg-[#1E1F1C]/6 dark:hover:bg-white/10 transition-colors cursor-pointer"
            >
              <MessageSquarePlus className="w-4 h-4" />
            </button>
            {activeThread && (
              <button
                type="button"
                onClick={() =>
                  onToggleArchiveThread(activeThread.id, !activeThread.isArchived)
                }
                title={activeThread.isArchived ? '解除封存此對話' : '封存此對話'}
                aria-label={activeThread.isArchived ? '解除封存此對話' : '封存此對話'}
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
              title="清除目前對話訊息"
              aria-label="清除目前對話訊息"
              className="p-1.5 rounded-md text-[#4F4D47] dark:text-[#A8A49B] hover:text-red-700 dark:hover:text-red-400 hover:bg-red-500/8 disabled:opacity-35 transition-colors cursor-pointer"
            >
              <Eraser className="w-4 h-4" />
            </button>
            {isSidebarMode && onCollapseSidebar && (
              <button
                type="button"
                onClick={onCollapseSidebar}
                title="收起聊天欄"
                aria-label="收起聊天欄"
                className="p-1.5 rounded-md text-[#4F4D47] dark:text-[#A8A49B] hover:text-[#1E1F1C] dark:hover:text-white hover:bg-[#1E1F1C]/6 dark:hover:bg-white/10 transition-colors cursor-pointer"
              >
                <PanelRightClose className="w-4 h-4" />
              </button>
            )}
          </div>
        </header>

        {/* Connection Mode & Authorised External Context Banner */}
        <div className="px-4 py-2 bg-[#EFECE5] dark:bg-[#232421] border-b border-[#1E1F1C]/8 dark:border-white/10 text-[11.5px] text-[#4F4D47] dark:text-[#C2BEB5] flex flex-wrap items-center justify-between gap-2 shrink-0">
          {connectionMode === 'connected' ? (
            <span>
              <strong className="font-semibold text-[#2F5E4E] dark:text-[#6BAF96]">
                已連接模式
              </strong>
              ：目前使用設定的模型「{connectedModelLabel}」回應。
            </span>
          ) : (
            <span>
              <strong className="font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                模擬模式（Mock Mode）
              </strong>
              ：由本地創作夥伴產生模擬回覆，並非真實外部 AI 模型。
            </span>
          )}

          <span className="flex items-center gap-1 text-[11px] text-[#6E6C66] dark:text-[#9D9A93] font-tabular">
            <Shield className="w-3 h-3" />
            <span>
              已授權外部紀錄：{authorisedArchiveSummary.authorisedRecordCount} 筆 /{' '}
              {authorisedArchiveSummary.authorisedMessageCount} 則
            </span>
          </span>
        </div>

        {/* Archived Thread Notice */}
        {activeThread?.isArchived && (
          <div className="flex items-center justify-between gap-2 px-4 py-2 bg-[#FAF5E8] dark:bg-[#2A261C] border-b border-[#D8CCA8] dark:border-[#635634] text-xs text-[#6B5426] dark:text-[#E2C88A] shrink-0">
            <span>此對話已封存，解除封存後即可繼續對話。</span>
            <button
              type="button"
              onClick={() => onToggleArchiveThread(activeThread.id, false)}
              className="px-2.5 py-1 rounded bg-[#2F5E4E] text-white text-xs cursor-pointer"
            >
              解除封存
            </button>
          </div>
        )}

        {/* Inline Clear Confirmation */}
        {confirmClear && activeThread && (
          <div className="flex items-center justify-between gap-2 px-4 py-2 bg-red-50 dark:bg-red-950/50 border-b border-red-200 dark:border-red-900 text-xs text-red-900 dark:text-red-200 shrink-0">
            <span>確定要清除這段對話的訊息嗎？</span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  onClearThreadMessages(activeThread.id);
                  setConfirmClear(false);
                }}
                className="px-2.5 py-1 rounded bg-red-700 text-white hover:bg-red-800 cursor-pointer"
              >
                確定清除
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="px-2 py-1 rounded bg-white dark:bg-[#272926] border border-red-200 dark:border-red-800 text-red-800 dark:text-red-200 cursor-pointer"
              >
                取消
              </button>
            </div>
          </div>
        )}

        {/* Message Stream */}
        <div className="flex-1 min-h-0 overflow-y-auto px-4 py-4 space-y-4">
          {!activeThread || activeThread.messages.length === 0 ? (
            <div className="max-w-md mx-auto mt-8 rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/8 dark:border-white/10 p-5 text-center">
              <p className="text-sm font-medium text-[#1E1F1C] dark:text-[#ECEAE4]">
                還沒想清楚也沒關係，從一句零碎的想法開始吧
              </p>
              <p className="text-xs text-[#6E6C66] dark:text-[#9D9A93] leading-relaxed mt-2">
                這裡的對話紀錄完全獨立保存，不會與「AI 對話紀錄庫」中的外部匯入紀錄混雜。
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
                  <div className="flex items-center gap-1.5 text-[11px] text-[#7A7770] dark:text-[#9D9A93] mb-1 px-1">
                    <span>
                      {isUser
                        ? '你'
                        : isConnectedMsg
                          ? `AI 夥伴（已連接：${msg.modelLabel ?? '外部模型'}）`
                          : '創作夥伴（模擬模式）'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-tabular">{formatRelativeOrDate(msg.createdAt)}</span>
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
                      className={`max-w-[90%] rounded-xl px-3.5 py-2.5 text-[13.5px] leading-relaxed whitespace-pre-wrap ${
                        isUser
                          ? 'bg-[#2F5E4E] text-white'
                          : 'bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 text-[#1E1F1C] dark:text-[#ECEAE4]'
                      }`}
                    >
                      {msg.content}
                    </div>
                  )}
                </div>
              );
            })
          )}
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
                      setPendingAttachments((prev) => prev.filter((x) => x.id !== att.id))
                    }
                    aria-label={`移除附件 ${att.name}`}
                    className="absolute right-1 top-1/2 -translate-y-1/2 p-0.5 text-[#6E6C66] dark:text-[#9D9A93] hover:text-[#1E1F1C] dark:hover:text-white cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <textarea
            rows={3}
            value={inputValue}
            disabled={Boolean(activeThread?.isArchived)}
            onChange={(e) => setInputValue(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={
              activeThread?.isArchived
                ? '此對話已封存，請先解除封存再繼續輸入'
                : '把模糊的想法說給夥伴聽⋯（Enter 傳送，Shift + Enter 換行）'
            }
            aria-label="輸入訊息給創作夥伴"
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
              <span>附加圖片或文件</span>
            </button>

            <button
              type="button"
              onClick={handleSend}
              disabled={
                Boolean(activeThread?.isArchived) ||
                (!inputValue.trim() && pendingAttachments.length === 0)
              }
              className="flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md bg-[#2F5E4E] text-white hover:bg-[#264D40] disabled:opacity-40 transition-colors cursor-pointer"
            >
              <span>傳送</span>
              <Send className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};
