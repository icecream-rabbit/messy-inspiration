import React, { useMemo, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  Check,
  CheckSquare,
  Copy,
  FileText,
  Folder,
  FolderKanban,
  Pencil,
  Plus,
  Shield,
  ShieldOff,
  Sparkles,
  Star,
  StickyNote,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext';
import {
  AiConnectionProfile,
  ArchiveFolder,
  ArchiveMessage,
  ArchiveProject,
  ArchiveRecord,
  ArchiveTag,
  ContentStatus,
  MessageAnnotation,
} from '../../types/models';
import { getExternalPlatformLabels } from '../../services/archiveImporter';
import {
  DEFAULT_BUDDY_ID,
  isArchiveMessageAuthorisedForBuddy,
  isArchiveWholeAuthorisedForBuddy,
} from '../../services/buddyContextService';
import { formatFullDateTime } from '../../utils/formatters';
import { MessageAnnotationsBlock } from '../shared/MessageAnnotationsBlock';

interface ArchiveDetailPageProps {
  record: ArchiveRecord;
  projects: ArchiveProject[];
  folders: ArchiveFolder[];
  tags: ArchiveTag[];
  messageAnnotations?: MessageAnnotation[];
  aiConnections?: AiConnectionProfile[];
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
  onCreateTag,
  onEnterEditMode,
  onUpdateRecord,
  onDeleteRecord,
  onSaveAnnotation,
  onDeleteAnnotation,
}) => {
  const { language, t } = useI18n();
  const d = t.archive.detail;
  const platformLabels = useMemo(
    () => getExternalPlatformLabels(language),
    [language]
  );
  const [targetBuddyId, setTargetBuddyId] = useState<string>('__all__');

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
    const text = [
      `${displayTitle} (${d.platformMeta(platLabel)})`,
      '',
      ...displayMessages.map(
        (m) =>
          `[${m.speakerName || (m.role === 'user' ? d.speakerUser : d.speakerAi)} · ${formatFullDateTime(
            m.timestamp,
            language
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
              <span>{d.formatMeta((record.originalFormat ?? 'json').toUpperCase())}</span>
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

        {/* Selective Buddy Access Permissions (Unified inside the same card) */}
        <div className="pt-3.5 border-t border-[#1E1F1C]/8 dark:border-white/10 space-y-2.5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <Shield className="w-4 h-4 text-[#2F5E4E] dark:text-[#6BAF96] shrink-0" />
                <h4 className="text-sm font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] wrap-anywhere">
                  {d.buddyAccessHeading}
                </h4>
              </div>
              <p className="text-xs text-[#6E6C66] dark:text-[#9D9A93] mt-1 wrap-anywhere">
                {d.buddyAccessDesc}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 max-w-full">
              <label className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/10 dark:border-white/12 text-xs max-w-full min-w-0">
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

              <label className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/10 dark:border-white/12 text-xs font-medium text-[#1E1F1C] dark:text-[#ECEAE4] cursor-pointer max-w-full">
                <input
                  type="checkbox"
                  checked={isWholeAuthorisedForTarget}
                  onChange={toggleWholeConversationAccess}
                  className="w-4 h-4 accent-[#2F5E4E] cursor-pointer shrink-0"
                />
                <span className="wrap-anywhere">{d.allowWholeConversation}</span>
              </label>
            </div>
          </div>

          <div className="text-[11.5px] text-[#5D5B55] dark:text-[#A8A49B] font-tabular wrap-anywhere">
            {d.buddyAccessStatus(authorisedMessageCount, displayMessages.length)}
            {!isWholeAuthorisedForTarget && d.buddyAccessHint}
          </div>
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
      <div className="rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#1E1F1C]/8 dark:border-white/10">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
            <FileText className="w-4 h-4 text-[#6E6C66] dark:text-[#9D9A93]" />
            <span>
              {viewVersion === 'original'
                ? d.transcriptOriginalTitle
                : d.transcriptWorkingTitle}
            </span>
          </div>
          <span className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93] font-tabular">
            {d.totalMessagesCount(displayMessages.length)}
          </span>
        </div>

        {displayMessages.length === 0 ? (
          <p className="text-xs text-[#6E6C66] dark:text-[#9D9A93] py-6 text-center">
            {d.noWorkingMessages}
          </p>
        ) : (
          <div className="space-y-3.5">
            {displayMessages.map((msg) => {
              const isChecked = selectedMsgIds.includes(msg.id);
              const isMsgAuthorised = isMessageAuthorisedForTarget(msg.id);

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
                      aria-label={d.selectMsgAria(msg.id)}
                      className="mt-1 w-4 h-4 accent-[#2F5E4E] cursor-pointer shrink-0"
                    />
                  )}

                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#6E6C66] dark:text-[#9D9A93] mb-1.5">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0">
                        <span className="font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] wrap-anywhere">
                          {msg.speakerName ||
                            (msg.role === 'user'
                              ? d.speakerUser
                              : msg.role === 'assistant'
                                ? d.speakerAi
                                : d.speakerSystem)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-tabular">
                          {formatFullDateTime(msg.timestamp, language)}
                        </span>
                      </div>

                      <button
                        type="button"
                        disabled={isWholeAuthorisedForTarget}
                        onClick={() => toggleSingleMessageAccess(msg.id)}
                        title={
                          isWholeAuthorisedForTarget
                            ? d.msgWholeAuthorisedTitle
                            : isMsgAuthorised
                              ? d.msgRevokeTitle
                              : d.msgAuthoriseTitle
                        }
                        className={`flex items-center gap-1 px-2.5 py-1 rounded text-[11px] transition-colors cursor-pointer disabled:cursor-default max-w-full ${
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
                    </div>

                    <div className="text-[13.5px] leading-relaxed text-[#1E1F1C] dark:text-[#ECEAE4] whitespace-pre-wrap wrap-anywhere">
                      {msg.content}
                    </div>

                    {onSaveAnnotation && onDeleteAnnotation && (
                      <MessageAnnotationsBlock
                        targetKind="archive_message"
                        containerId={record.id}
                        messageId={msg.id}
                        parentMessageAuthorised={isMsgAuthorised}
                        annotations={messageAnnotations}
                        aiConnections={aiConnections}
                        onSaveAnnotation={onSaveAnnotation}
                        onDeleteAnnotation={onDeleteAnnotation}
                      />
                    )}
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
