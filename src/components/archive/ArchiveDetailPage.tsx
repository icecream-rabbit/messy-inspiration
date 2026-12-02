import React, { useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  Check,
  CheckSquare,
  Copy,
  FileText,
  Pencil,
  Shield,
  ShieldOff,
  Sparkles,
  Star,
  StickyNote,
  Trash2,
} from 'lucide-react';
import { ArchiveMessage, ArchiveRecord } from '../../types/models';
import { EXTERNAL_PLATFORM_LABELS } from '../../services/archiveImporter';
import { formatFullDateTime } from '../../utils/formatters';

interface ArchiveDetailPageProps {
  record: ArchiveRecord;
  onEnterEditMode: () => void;
  onUpdateRecord: (updated: ArchiveRecord) => void;
  onDeleteRecord: (id: string) => void;
}

export const ArchiveDetailPage: React.FC<ArchiveDetailPageProps> = ({
  record,
  onEnterEditMode,
  onUpdateRecord,
  onDeleteRecord,
}) => {
  const [viewVersion, setViewVersion] = useState<'working' | 'original'>(
    record.editedMessages ? 'working' : 'original'
  );
  const [copiedNotice, setCopiedNotice] = useState(false);
  const [summaryNotice, setSummaryNotice] = useState(false);
  const [showNotePanel, setShowNotePanel] = useState(Boolean(record.userNotes));
  const [confirmDeleteRecord, setConfirmDeleteRecord] = useState(false);

  // Selection mode state
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedMsgIds, setSelectedMsgIds] = useState<string[]>([]);
  const [confirmDeleteMessages, setConfirmDeleteMessages] = useState(false);

  const hasEditedVersion = Boolean(record.editedMessages);
  const displayTitle =
    viewVersion === 'working' && record.editedTitle
      ? record.editedTitle
      : record.title;
  const displayMessages: ArchiveMessage[] =
    viewVersion === 'working' && record.editedMessages
      ? record.editedMessages
      : record.rawMessages;

  const buddyAccess = record.buddyAccess ?? {
    allowWholeConversation: false,
    messagePermissions: {},
  };

  const handleCopyTranscript = async () => {
    const text = [
      `${displayTitle}（來源：${
        EXTERNAL_PLATFORM_LABELS[record.sourcePlatform ?? 'other']
      }）`,
      '',
      ...displayMessages.map(
        (m) =>
          `[${m.speakerName || (m.role === 'user' ? '使用者' : 'AI')} · ${formatFullDateTime(
            m.timestamp
          )}]\n${m.content}`
      ),
    ].join('\n\n');

    try {
      await navigator.clipboard.writeText(text);
      setCopiedNotice(true);
      window.setTimeout(() => setCopiedNotice(false), 2000);
    } catch {
      // Clipboard fallback ignored cleanly
    }
  };

  const toggleWholeConversationAccess = () => {
    onUpdateRecord({
      ...record,
      buddyAccess: {
        ...buddyAccess,
        allowWholeConversation: !buddyAccess.allowWholeConversation,
      },
      updatedAt: Date.now(),
    });
  };

  const toggleSingleMessageAccess = (msgId: string) => {
    const current = Boolean(buddyAccess.messagePermissions[msgId]);
    onUpdateRecord({
      ...record,
      buddyAccess: {
        ...buddyAccess,
        messagePermissions: {
          ...buddyAccess.messagePermissions,
          [msgId]: !current,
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
    // Clears selection WITHOUT leaving selection mode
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
      updatedAt: Date.now(),
    });
  };

  const authorisedMessageCount = buddyAccess.allowWholeConversation
    ? displayMessages.length
    : displayMessages.filter((m) => Boolean(buddyAccess.messagePermissions[m.id]))
        .length;

  return (
    <div className="max-w-4xl mx-auto space-y-5">
      {/* Microsoft Word-Inspired Horizontal Toolbar */}
      <div
        role="toolbar"
        aria-label="對話紀錄工具列"
        className="sticky top-0 z-20 rounded-xl bg-white/95 dark:bg-[#232421]/95 backdrop-blur-xs border border-[#1E1F1C]/12 dark:border-white/12 px-3 py-2 shadow-xs flex flex-wrap items-center justify-between gap-2"
      >
        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={onEnterEditMode}
            className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#EFECE5] dark:hover:bg-white/10 transition-colors cursor-pointer"
          >
            <Pencil className="w-3.5 h-3.5 text-[#2F5E4E] dark:text-[#6BAF96]" />
            <span>編輯</span>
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
            <span>{copiedNotice ? '已複製' : '複製'}</span>
          </button>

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
            <span>{record.isArchived ? '解除封存' : '封存'}</span>
          </button>

          <button
            type="button"
            onClick={() => setConfirmDeleteRecord((prev) => !prev)}
            className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-red-500/10 hover:text-red-700 dark:hover:text-red-400 transition-colors cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>刪除</span>
          </button>

          <div className="h-4 w-px bg-[#1E1F1C]/12 dark:bg-white/15 mx-1" />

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
            <span>新增筆記</span>
          </button>

          <button
            type="button"
            onClick={() => setSummaryNotice((prev) => !prev)}
            className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md text-[#6E6C66] dark:text-[#9D9A93] hover:bg-[#EFECE5] dark:hover:bg-white/10 transition-colors cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>摘要（預留功能）</span>
          </button>
        </div>

        <div className="flex items-center gap-1.5">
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
            <span>{selectionMode ? '退出選取' : '選取訊息'}</span>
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
            <span>{record.isStarred ? '已收藏' : '收藏'}</span>
          </button>
        </div>
      </div>

      {/* Reserved Summary Feature Notice */}
      {summaryNotice && (
        <div className="rounded-lg bg-[#EFECE5] dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 px-4 py-2.5 text-xs text-[#4F4D47] dark:text-[#C2BEB5] flex items-center justify-between gap-2">
          <span>
            「對話摘要」已預留給後續階段實作。為保護原始匯入資料，不會在未經授權前自動改寫或摘要對話內容。
          </span>
          <button
            type="button"
            onClick={() => setSummaryNotice(false)}
            className="text-[#2F5E4E] dark:text-[#6BAF96] font-medium shrink-0 cursor-pointer"
          >
            關閉
          </button>
        </div>
      )}

      {/* Delete Whole Record Confirmation */}
      {confirmDeleteRecord && (
        <div className="rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 px-4 py-3 text-xs text-red-900 dark:text-red-200 flex items-center justify-between gap-3">
          <span>確定要永久刪除這筆匯入的外部對話紀錄嗎？此動作無法復原。</span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onDeleteRecord(record.id)}
              className="px-3 py-1 rounded bg-red-700 text-white hover:bg-red-800 cursor-pointer"
            >
              確認刪除
            </button>
            <button
              type="button"
              onClick={() => setConfirmDeleteRecord(false)}
              className="px-3 py-1 rounded bg-white dark:bg-[#272926] border border-red-200 dark:border-red-800 cursor-pointer"
            >
              取消
            </button>
          </div>
        </div>
      )}

      {/* Metadata Header Card (Read Mode) */}
      <div className="rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#6E6C66] dark:text-[#9D9A93] mb-2 font-tabular">
          <div className="flex flex-wrap items-center gap-2">
            <span>
              來源平台：{EXTERNAL_PLATFORM_LABELS[record.sourcePlatform ?? 'other']}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              原始格式：{(record.originalFormat ?? 'json').toUpperCase()}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              匯入日期：{formatFullDateTime(record.importedAt ?? record.createdAt)}
            </span>
          </div>
          {record.isArchived && (
            <span className="text-[#8C6D3F] dark:text-[#DFBE78] font-medium">
              狀態：已封存
            </span>
          )}
        </div>

        <h3 className="text-xl font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
          {displayTitle}
        </h3>

        {/* Original vs Edited Version Switcher */}
        {hasEditedVersion && (
          <div className="mt-3 pt-3 border-t border-[#1E1F1C]/8 dark:border-white/10 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1 p-1 rounded-lg bg-[#EFECE5] dark:bg-[#171816]">
              <button
                type="button"
                onClick={() => setViewVersion('working')}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  viewVersion === 'working'
                    ? 'bg-white dark:bg-[#2A2C29] text-[#1E1F1C] dark:text-[#ECEAE4] shadow-xs'
                    : 'text-[#5D5B55] dark:text-[#9D9A93]'
                }`}
              >
                個人編修版本（{record.editedMessages?.length ?? 0} 則）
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
                原始匯入保護版本（{record.rawMessages.length} 則）
              </button>
            </div>
            <span className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93]">
              原始匯入版本受到唯讀保護，不會因編修或刪減訊息而遺失
            </span>
          </div>
        )}
      </div>

      {/* Personal Notes (Stored Separately from Original Transcript) */}
      {showNotePanel && (
        <div className="rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-5">
          <div className="flex items-center justify-between gap-2 mb-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
              <StickyNote className="w-4 h-4 text-[#8C6D3F]" />
              <span>個人補充筆記（獨立保存，不影響原始對話）</span>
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
            placeholder="寫下這份外部 AI 對話帶給你的靈感、矛盾點或想保留的原因⋯"
            className="w-full rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/10 dark:border-white/12 px-3 py-2 text-xs leading-relaxed text-[#1E1F1C] dark:text-[#ECEAE4] focus:outline-none focus:border-[#2F5E4E]"
          />
        </div>
      )}

      {/* Selective Buddy Access Permissions Panel */}
      <div className="rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Shield className="w-4 h-4 text-[#2F5E4E] dark:text-[#6BAF96]" />
              <h4 className="text-sm font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                Buddy 選擇性讀取授權
              </h4>
            </div>
            <p className="text-xs text-[#6E6C66] dark:text-[#9D9A93] mt-1">
              未授權的內容對「Chat with buddies」完全不可見；全域 AI 設定不會覆蓋此處的個別權限，且夥伴永遠無法修改或刪除紀錄。
            </p>
          </div>

          <label className="flex items-center gap-2 px-3 py-2 rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/10 dark:border-white/12 text-xs font-medium text-[#1E1F1C] dark:text-[#ECEAE4] cursor-pointer shrink-0">
            <input
              type="checkbox"
              checked={buddyAccess.allowWholeConversation}
              onChange={toggleWholeConversationAccess}
              className="w-4 h-4 accent-[#2F5E4E] cursor-pointer"
            />
            <span>授權整份對話給夥伴讀取</span>
          </label>
        </div>

        <div className="mt-2.5 text-[11.5px] text-[#5D5B55] dark:text-[#A8A49B] font-tabular">
          目前授權狀態：{authorisedMessageCount} / {displayMessages.length} 則訊息可供夥伴讀取
          {!buddyAccess.allowWholeConversation &&
            '（可在下方針對單一提問或 AI 回應個別授權）'}
        </div>
      </div>

      {/* Individual Message Selection Mode Bar */}
      {selectionMode && (
        <div className="sticky top-[54px] z-10 rounded-xl bg-[#EBF2EF] dark:bg-[#22352E] border border-[#2F5E4E]/30 px-4 py-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] font-tabular">
              訊息選取模式 · 已選取 {selectedMsgIds.length} 則訊息
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={handleSelectAll}
                className="px-2.5 py-1 text-xs rounded bg-white dark:bg-[#1C1D1B] border border-[#1E1F1C]/12 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4] cursor-pointer"
              >
                全選
              </button>
              <button
                type="button"
                onClick={handleDeselectAll}
                className="px-2.5 py-1 text-xs rounded bg-white dark:bg-[#1C1D1B] border border-[#1E1F1C]/12 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4] cursor-pointer"
              >
                取消全選
              </button>
              <button
                type="button"
                disabled={selectedMsgIds.length === 0}
                onClick={() => handleBatchAuthorizeSelected(true)}
                className="px-2.5 py-1 text-xs rounded bg-[#2F5E4E] text-white disabled:opacity-40 cursor-pointer"
              >
                授權已選給夥伴
              </button>
              <button
                type="button"
                disabled={selectedMsgIds.length === 0}
                onClick={() => handleBatchAuthorizeSelected(false)}
                className="px-2.5 py-1 text-xs rounded bg-white dark:bg-[#1C1D1B] border border-[#1E1F1C]/12 dark:border-white/15 text-[#4F4D47] dark:text-[#C2BEB5] disabled:opacity-40 cursor-pointer"
              >
                撤銷已選授權
              </button>
              <button
                type="button"
                disabled={selectedMsgIds.length === 0}
                onClick={() => setConfirmDeleteMessages(true)}
                className="px-2.5 py-1 text-xs rounded bg-red-700 text-white disabled:opacity-40 cursor-pointer"
              >
                刪除已選
              </button>
              <button
                type="button"
                onClick={handleCancelSelection}
                className="px-2.5 py-1 text-xs text-[#4F4D47] dark:text-[#C2BEB5] hover:text-[#1E1F1C] dark:hover:text-white cursor-pointer"
              >
                取消選取
              </button>
            </div>
          </div>

          {confirmDeleteMessages && selectedMsgIds.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#2F5E4E]/20 text-xs text-red-900 dark:text-red-200">
              <span>
                確定從個人編修版本中刪除這 {selectedMsgIds.length} 則訊息？（「原始匯入保護版本」仍會完整保留）
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleDeleteSelectedMessages}
                  className="px-2.5 py-1 rounded bg-red-700 text-white cursor-pointer"
                >
                  確定刪除訊息
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteMessages(false)}
                  className="px-2.5 py-1 rounded bg-white dark:bg-[#1C1D1B] border border-[#1E1F1C]/15 cursor-pointer"
                >
                  取消
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Conversation Transcript */}
      <div className="rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-5 space-y-4">
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#1E1F1C]/8 dark:border-white/10">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
            <FileText className="w-4 h-4 text-[#6E6C66] dark:text-[#9D9A93]" />
            <span>
              {viewVersion === 'original'
                ? '原始匯入對話全文（唯讀保護）'
                : '個人編修版本對話內容'}
            </span>
          </div>
          <span className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93] font-tabular">
            共 {displayMessages.length} 則訊息
          </span>
        </div>

        {displayMessages.length === 0 ? (
          <p className="text-xs text-[#6E6C66] dark:text-[#9D9A93] py-6 text-center">
            目前這個編修版本沒有剩餘訊息，可切換至「原始匯入保護版本」檢視或於編輯模式還原。
          </p>
        ) : (
          <div className="space-y-3.5">
            {displayMessages.map((msg) => {
              const isChecked = selectedMsgIds.includes(msg.id);
              const isMsgAuthorised =
                buddyAccess.allowWholeConversation ||
                Boolean(buddyAccess.messagePermissions[msg.id]);

              return (
                <div
                  key={msg.id}
                  className={`flex items-start gap-3 rounded-lg p-3.5 border transition-colors ${
                    isChecked
                      ? 'bg-[#EBF2EF]/70 dark:bg-[#22352E]/60 border-[#2F5E4E]'
                      : 'bg-[#FAF9F5] dark:bg-[#1A1B19] border-[#1E1F1C]/8 dark:border-white/10'
                  }`}
                >
                  {selectionMode && (
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={() => toggleSelectMsg(msg.id)}
                      aria-label={`選取訊息 ${msg.id}`}
                      className="mt-1 w-4 h-4 accent-[#2F5E4E] cursor-pointer shrink-0"
                    />
                  )}

                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#6E6C66] dark:text-[#9D9A93] mb-1.5">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                          {msg.speakerName ||
                            (msg.role === 'user'
                              ? '使用者提問'
                              : msg.role === 'assistant'
                                ? 'AI 回應'
                                : '系統訊息')}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-tabular">
                          {formatFullDateTime(msg.timestamp)}
                        </span>
                      </div>

                      <button
                        type="button"
                        disabled={buddyAccess.allowWholeConversation}
                        onClick={() => toggleSingleMessageAccess(msg.id)}
                        title={
                          buddyAccess.allowWholeConversation
                            ? '已授權整份對話'
                            : isMsgAuthorised
                              ? '點擊撤銷此則訊息授權'
                              : '點擊授權此則訊息給夥伴讀取'
                        }
                        className={`flex items-center gap-1 px-2 py-0.5 rounded text-[11px] transition-colors cursor-pointer disabled:cursor-default ${
                          isMsgAuthorised
                            ? 'text-[#2F5E4E] dark:text-[#78C4A8] bg-[#EBF2EF] dark:bg-[#22352E]'
                            : 'text-[#7A7770] dark:text-[#9D9A93] hover:bg-[#EFECE5] dark:hover:bg-white/10'
                        }`}
                      >
                        {isMsgAuthorised ? (
                          <Shield className="w-3 h-3" />
                        ) : (
                          <ShieldOff className="w-3 h-3" />
                        )}
                        <span>
                          {isMsgAuthorised ? '已授權夥伴讀取' : '未授權夥伴'}
                        </span>
                      </button>
                    </div>

                    <div className="text-[13.5px] leading-relaxed text-[#1E1F1C] dark:text-[#ECEAE4] whitespace-pre-wrap">
                      {msg.content}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
