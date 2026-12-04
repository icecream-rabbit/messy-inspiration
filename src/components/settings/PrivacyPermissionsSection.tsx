import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Search,
  Shield,
  ShieldOff,
} from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext';
import { getExternalPlatformLabels } from '../../services/archiveImporter';
import {
  AiConnectionProfile,
  ArchiveRecord,
  ExternalAiPlatform,
} from '../../types/models';

interface PrivacyPermissionsSectionProps {
  archiveRecords: ArchiveRecord[];
  aiConnections: AiConnectionProfile[];
  onUpdateArchiveRecord: (record: ArchiveRecord) => void;
  onBulkUpdateArchiveRecords: (records: ArchiveRecord[]) => void;
}

type PermissionStatusFilter = 'all' | 'whole' | 'partial' | 'none';
const PAGE_SIZE = 20;

function getRecordPermissionStatus(rec: ArchiveRecord): {
  kind: 'whole' | 'partial' | 'none';
  authorisedCount: number;
  totalMessages: number;
} {
  const msgs = rec.editedMessages ?? rec.rawMessages;
  const access = rec.buddyAccess ?? {
    allowWholeConversation: false,
    messagePermissions: {},
  };
  if (access.allowWholeConversation) {
    return {
      kind: 'whole',
      authorisedCount: msgs.length,
      totalMessages: msgs.length,
    };
  }
  const authorisedCount = msgs.filter((m) =>
    Boolean(access.messagePermissions[m.id])
  ).length;
  return {
    kind: authorisedCount > 0 ? 'partial' : 'none',
    authorisedCount,
    totalMessages: msgs.length,
  };
}

export const PrivacyPermissionsSection: React.FC<PrivacyPermissionsSectionProps> = ({
  archiveRecords,
  aiConnections,
  onUpdateArchiveRecord,
  onBulkUpdateArchiveRecords,
}) => {
  const { language, t } = useI18n();
  const p = t.settings.privacy;
  const platformLabels = useMemo(
    () => getExternalPlatformLabels(language),
    [language]
  );

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<PermissionStatusFilter>('all');
  const [platformFilter, setPlatformFilter] = useState<'all' | ExternalAiPlatform>('all');
  const [currentPage, setCurrentPage] = useState(1);

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [expandedRecordIds, setExpandedRecordIds] = useState<Record<string, boolean>>({});
  const [targetBuddyId, setTargetBuddyId] = useState<string>('default_buddy');
  const [pendingBulkAction, setPendingBulkAction] = useState<'grant' | 'revoke' | null>(null);
  const [appliedNotice, setAppliedNotice] = useState<string | null>(null);

  const auditedRecords = useMemo(() => {
    return archiveRecords.map((record) => ({
      record,
      ...getRecordPermissionStatus(record),
    }));
  }, [archiveRecords]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return auditedRecords.filter(({ record, kind }) => {
      if (statusFilter !== 'all' && kind !== statusFilter) return false;
      const platform = record.sourcePlatform ?? 'other';
      if (platformFilter !== 'all' && platform !== platformFilter) return false;

      if (!q) return true;
      const title = (record.editedTitle ?? record.title).toLowerCase();
      const notes = (record.userNotes ?? '').toLowerCase();
      const platName = platformLabels[platform].toLowerCase();
      const inMsgs = (record.editedMessages ?? record.rawMessages).some((m) =>
        m.content.toLowerCase().includes(q)
      );
      return (
        title.includes(q) ||
        notes.includes(q) ||
        platName.includes(q) ||
        inMsgs
      );
    });
  }, [auditedRecords, searchQuery, statusFilter, platformFilter, platformLabels]);

  const totalPages = Math.max(1, Math.ceil(filteredItems.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const visibleItems = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredItems.slice(start, start + PAGE_SIZE);
  }, [filteredItems, safePage]);

  const selectedRecords = useMemo(() => {
    const idSet = new Set(selectedIds);
    return auditedRecords.filter((item) => idSet.has(item.record.id));
  }, [auditedRecords, selectedIds]);

  const selectedStateBreakdown = useMemo(() => {
    let whole = 0;
    let partial = 0;
    let none = 0;
    for (const item of selectedRecords) {
      if (item.kind === 'whole') whole++;
      else if (item.kind === 'partial') partial++;
      else none++;
    }
    const distinctCount = [whole > 0, partial > 0, none > 0].filter(Boolean).length;
    return {
      whole,
      partial,
      none,
      hasMixedStates: distinctCount > 1,
    };
  }, [selectedRecords]);

  const targetBuddyLabel = useMemo(() => {
    if (targetBuddyId === 'default_buddy') return p.buddyTargetDefault;
    const conn = aiConnections.find((c) => c.id === targetBuddyId);
    return conn ? `${p.buddyTargetDefault} (${conn.displayName})` : p.buddyTargetDefault;
  }, [targetBuddyId, aiConnections, p.buddyTargetDefault]);

  const toggleSelectRecord = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
    setPendingBulkAction(null);
  };

  const handleSelectAllVisible = () => {
    const visibleIds = visibleItems.map((i) => i.record.id);
    setSelectedIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
    setPendingBulkAction(null);
  };

  const handleSelectAllMatching = () => {
    const matchingIds = filteredItems.map((i) => i.record.id);
    setSelectedIds((prev) => Array.from(new Set([...prev, ...matchingIds])));
    setPendingBulkAction(null);
  };

  const handleDeselectAll = () => {
    setSelectedIds([]);
    setPendingBulkAction(null);
  };

  const handleConfirmBulkApply = () => {
    if (!pendingBulkAction || selectedRecords.length === 0) return;
    const grant = pendingBulkAction === 'grant';
    const now = Date.now();

    const updatedRecords: ArchiveRecord[] = selectedRecords.map(({ record }) => {
      const msgs = record.editedMessages ?? record.rawMessages;
      const nextMessagePermissions: Record<string, boolean> = {};
      if (grant) {
        msgs.forEach((m) => {
          nextMessagePermissions[m.id] = true;
        });
      }
      return {
        ...record,
        buddyAccess: {
          allowWholeConversation: grant,
          messagePermissions: nextMessagePermissions,
        },
        readPermissions: nextMessagePermissions,
        updatedAt: now,
      };
    });

    onBulkUpdateArchiveRecords(updatedRecords);
    setAppliedNotice(p.bulkAppliedNotice(updatedRecords.length));
    setPendingBulkAction(null);
    window.setTimeout(() => setAppliedNotice(null), 4000);
  };

  const handleSetIndividualWholeAccess = (rec: ArchiveRecord, grant: boolean) => {
    onUpdateArchiveRecord({
      ...rec,
      buddyAccess: {
        allowWholeConversation: grant,
        messagePermissions: {},
      },
      readPermissions: {},
      updatedAt: Date.now(),
    });
  };

  const handleToggleSingleMessagePermission = (
    rec: ArchiveRecord,
    msgId: string
  ) => {
    const currentAccess = rec.buddyAccess ?? {
      allowWholeConversation: false,
      messagePermissions: {},
    };
    const nextVal = !Boolean(currentAccess.messagePermissions[msgId]);
    onUpdateArchiveRecord({
      ...rec,
      buddyAccess: {
        ...currentAccess,
        messagePermissions: {
          ...currentAccess.messagePermissions,
          [msgId]: nextVal,
        },
      },
      updatedAt: Date.now(),
    });
  };

  return (
    <section className="rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-4 sm:p-6 space-y-5">
      <div>
        <h3 className="text-base font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
          {p.title}
        </h3>
        <p className="text-xs text-[#5D5B55] dark:text-[#A8A49B] leading-relaxed mt-1">
          {p.desc}
        </p>
      </div>

      <div className="rounded-lg bg-[#EFECE5] dark:bg-[#171816] p-3.5 text-xs text-[#46443F] dark:text-[#C2BEB5] space-y-1">
        <div>• {p.ruleBullet1}</div>
        <div>• {p.ruleBullet2}</div>
        <div>• {p.ruleBullet3}</div>
      </div>

      {/* Search & Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
        <div className="relative flex items-center sm:col-span-6">
          <Search className="w-3.5 h-3.5 text-[#6E6C66] dark:text-[#9D9A93] absolute left-2.5 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setCurrentPage(1);
            }}
            placeholder={p.searchPlaceholder}
            aria-label={p.searchAria}
            className="w-full pl-8 pr-3 py-2 text-xs rounded-md bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4] placeholder:text-[#8A8780] focus:outline-none focus:border-[#2F5E4E]"
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value as PermissionStatusFilter);
            setCurrentPage(1);
          }}
          aria-label={p.filterStatusAria}
          className="sm:col-span-3 px-2.5 py-2 text-xs rounded-md bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4]"
        >
          <option value="all">{p.filterAllStatuses}</option>
          <option value="whole">{p.filterFull}</option>
          <option value="partial">{p.filterPartial}</option>
          <option value="none">{p.filterNone}</option>
        </select>

        <select
          value={platformFilter}
          onChange={(e) => {
            setPlatformFilter(e.target.value as 'all' | ExternalAiPlatform);
            setCurrentPage(1);
          }}
          aria-label={p.filterPlatformAria}
          className="sm:col-span-3 px-2.5 py-2 text-xs rounded-md bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4]"
        >
          <option value="all">{p.filterAllPlatforms}</option>
          {(Object.keys(platformLabels) as ExternalAiPlatform[]).map((plat) => (
            <option key={plat} value={plat}>
              {platformLabels[plat]}
            </option>
          ))}
        </select>
      </div>

      {/* Explicit Selection Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/10 dark:border-white/12">
        <span className="text-xs font-medium text-[#1E1F1C] dark:text-[#ECEAE4] font-tabular">
          {p.selectionSummary(
            selectedIds.length,
            filteredItems.length,
            archiveRecords.length
          )}
        </span>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={visibleItems.length === 0}
            onClick={handleSelectAllVisible}
            className="px-2.5 py-1.5 text-xs font-medium rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#EFECE5] dark:hover:bg-white/10 disabled:opacity-40 cursor-pointer"
          >
            {p.selectVisibleBtn(visibleItems.length)}
          </button>

          <button
            type="button"
            disabled={filteredItems.length === 0}
            onClick={handleSelectAllMatching}
            className="px-2.5 py-1.5 text-xs font-medium rounded-md bg-[#EBF2EF] dark:bg-[#22352E] border border-[#2F5E4E]/25 text-[#2F5E4E] dark:text-[#88C7B0] hover:opacity-90 disabled:opacity-40 cursor-pointer"
          >
            {p.selectMatchingBtn(filteredItems.length)}
          </button>

          <button
            type="button"
            disabled={selectedIds.length === 0}
            onClick={handleDeselectAll}
            className="px-2.5 py-1.5 text-xs rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/15 text-[#5D5B55] dark:text-[#A8A49B] hover:text-[#1E1F1C] dark:hover:text-white disabled:opacity-40 cursor-pointer"
          >
            {p.deselectAllBtn}
          </button>
        </div>
      </div>

      {/* Applied Toast */}
      {appliedNotice && (
        <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-lg bg-[#EBF2EF] dark:bg-[#22352E] border border-[#2F5E4E]/25 text-xs text-[#2F5E4E] dark:text-[#88C7B0] font-medium">
          <Check className="w-4 h-4 shrink-0" />
          <span>{appliedNotice}</span>
        </div>
      )}

      {/* Bulk Action & Mixed-State Review Panel */}
      {selectedIds.length > 0 && (
        <div className="rounded-lg bg-[#EBF2EF]/80 dark:bg-[#22352E]/70 border border-[#2F5E4E]/30 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-xs font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] font-tabular">
              {p.bulkPanelTitle(selectedIds.length)}
            </h4>
            <span className="text-[11px] text-[#46443F] dark:text-[#C2BEB5] font-tabular">
              {p.bulkStateBreakdown(
                selectedStateBreakdown.whole,
                selectedStateBreakdown.partial,
                selectedStateBreakdown.none
              )}
            </span>
          </div>

          {selectedStateBreakdown.hasMixedStates && (
            <div className="flex items-start gap-2 rounded-md bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 px-3 py-2 text-xs text-amber-900 dark:text-amber-200">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{p.mixedStateWarning}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <label className="text-xs text-[#46443F] dark:text-[#C2BEB5] shrink-0">
              {p.buddyTargetLabel}
            </label>
            <select
              value={targetBuddyId}
              onChange={(e) => setTargetBuddyId(e.target.value)}
              aria-label={p.buddyTargetLabel}
              className="w-full sm:flex-1 sm:min-w-[200px] max-w-full px-2.5 py-2 md:py-1.5 text-xs rounded-md bg-white dark:bg-[#171816] border border-[#1E1F1C]/15 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4]"
            >
              <option value="default_buddy">{p.buddyTargetDefault}</option>
              {aiConnections.map((c) => (
                <option key={c.id} value={c.id}>
                  {p.buddyTargetDefault} — {c.displayName}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => setPendingBulkAction('grant')}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-[#2F5E4E] hover:bg-[#264D40] text-white cursor-pointer"
            >
              <Shield className="w-3.5 h-3.5" />
              <span>{p.grantAccessBtn}</span>
            </button>
            <button
              type="button"
              onClick={() => setPendingBulkAction('revoke')}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-white dark:bg-[#1C1D1B] border border-red-300 dark:border-red-800 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
            >
              <ShieldOff className="w-3.5 h-3.5" />
              <span>{p.revokeAccessBtn}</span>
            </button>
          </div>

          {pendingBulkAction && (
            <div className="rounded-md bg-white dark:bg-[#171816] border border-[#1E1F1C]/15 dark:border-white/15 p-3.5 space-y-2.5">
              <div className="text-xs font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                {p.confirmBulkTitle}
              </div>
              <p className="text-xs text-[#46443F] dark:text-[#C2BEB5] leading-relaxed">
                {pendingBulkAction === 'grant'
                  ? p.confirmBulkGrantDesc(selectedRecords.length, targetBuddyLabel)
                  : p.confirmBulkRevokeDesc(selectedRecords.length, targetBuddyLabel)}
              </p>
              <p className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93]">
                {p.confirmBulkImmutableNote}
              </p>
              <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setPendingBulkAction(null)}
                  className="px-3 py-1.5 text-xs rounded-md bg-[#EFECE5] dark:bg-[#232421] text-[#1E1F1C] dark:text-[#ECEAE4] cursor-pointer"
                >
                  {p.cancelBtn}
                </button>
                <button
                  type="button"
                  onClick={handleConfirmBulkApply}
                  className={`px-3.5 py-1.5 text-xs font-medium rounded-md text-white cursor-pointer ${
                    pendingBulkAction === 'revoke'
                      ? 'bg-red-700 hover:bg-red-800'
                      : 'bg-[#2F5E4E] hover:bg-[#264D40]'
                  }`}
                >
                  {p.confirmApplyBtn}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Records List */}
      <div className="space-y-2.5">
        {archiveRecords.length === 0 ? (
          <p className="text-xs text-[#6E6C66] dark:text-[#9D9A93] py-2">
            {p.noRecords}
          </p>
        ) : filteredItems.length === 0 ? (
          <p className="text-xs text-[#6E6C66] dark:text-[#9D9A93] py-2">
            {p.noMatchingRecords}
          </p>
        ) : (
          visibleItems.map(({ record, kind, authorisedCount, totalMessages }) => {
            const isChecked = selectedIds.includes(record.id);
            const isExpanded = Boolean(expandedRecordIds[record.id]);
            const msgs = record.editedMessages ?? record.rawMessages;
            const access = record.buddyAccess ?? {
              allowWholeConversation: false,
              messagePermissions: {},
            };

            return (
              <div
                key={record.id}
                className={`rounded-lg border transition-colors ${
                  isChecked
                    ? 'bg-[#EBF2EF]/55 dark:bg-[#22352E]/45 border-[#2F5E4E]/45'
                    : 'bg-[#FAF9F5] dark:bg-[#171816] border-[#1E1F1C]/10 dark:border-white/12'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-3 p-3.5">
                  <div className="flex items-start gap-2.5 min-w-0 flex-1">
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={() => toggleSelectRecord(record.id)}
                      aria-label={record.editedTitle ?? record.title}
                      className="mt-0.5 w-4 h-4 accent-[#2F5E4E] cursor-pointer shrink-0"
                    />

                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] wrap-anywhere">
                        {record.editedTitle ?? record.title}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#6E6C66] dark:text-[#9D9A93] mt-1 font-tabular">
                        <span>{platformLabels[record.sourcePlatform ?? 'other']}</span>
                        <span aria-hidden="true">·</span>
                        {kind === 'whole' ? (
                          <span className="flex items-center gap-1 text-[#2F5E4E] dark:text-[#78C4A8] font-medium">
                            <Shield className="w-3 h-3 shrink-0" />
                            {p.statusWhole(totalMessages)}
                          </span>
                        ) : kind === 'partial' ? (
                          <span className="flex items-center gap-1 text-[#8C6D3F] dark:text-[#D9B675] font-medium">
                            <Shield className="w-3 h-3 shrink-0" />
                            {p.statusPartial(authorisedCount, totalMessages)}
                          </span>
                        ) : (
                          <span className="flex items-center gap-1">
                            <ShieldOff className="w-3 h-3 shrink-0" />
                            {p.statusNone}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Individual Record Controls */}
                  <div className="flex flex-wrap items-center gap-1.5 max-w-full shrink-0">
                    {kind !== 'whole' && (
                      <button
                        type="button"
                        onClick={() => handleSetIndividualWholeAccess(record, true)}
                        className="px-2.5 py-1 text-xs font-medium rounded-md bg-white dark:bg-[#232421] border border-[#2F5E4E]/30 text-[#2F5E4E] dark:text-[#78C4A8] hover:bg-[#EBF2EF] dark:hover:bg-[#22352E] cursor-pointer"
                      >
                        {p.individualGrantWhole}
                      </button>
                    )}

                    {authorisedCount > 0 && (
                      <button
                        type="button"
                        onClick={() => handleSetIndividualWholeAccess(record, false)}
                        className="px-2.5 py-1 text-xs font-medium rounded-md bg-white dark:bg-[#232421] border border-red-300 dark:border-red-800 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                      >
                        {p.individualRevokeAll}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() =>
                        setExpandedRecordIds((prev) => ({
                          ...prev,
                          [record.id]: !isExpanded,
                        }))
                      }
                      className="flex items-center gap-1 px-2.5 py-1 text-xs rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/15 text-[#4F4D47] dark:text-[#C2BEB5] hover:text-[#1E1F1C] dark:hover:text-white cursor-pointer"
                    >
                      <span>
                        {isExpanded ? p.individualHideMsgs : p.individualManageMsgs}
                      </span>
                      {isExpanded ? (
                        <ChevronUp className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </div>

                {/* Expandable Per-Message Granular Permission Controls */}
                {isExpanded && (
                  <div className="px-3.5 pb-3.5 pt-2 border-t border-[#1E1F1C]/8 dark:border-white/10 space-y-2">
                    {access.allowWholeConversation ? (
                      <p className="text-[11px] text-[#5D5B55] dark:text-[#A8A49B]">
                        {p.msgWholeNote}
                      </p>
                    ) : (
                      <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                        {msgs.map((m) => {
                          const msgAllowed = Boolean(access.messagePermissions[m.id]);
                          const speaker =
                            m.speakerName ||
                            (m.role === 'user'
                              ? t.archive.detail.speakerUser
                              : m.role === 'assistant'
                                ? t.archive.detail.speakerAi
                                : t.archive.detail.speakerSystem);
                          return (
                            <label
                              key={m.id}
                              className="flex items-start gap-2 p-2 rounded bg-white dark:bg-[#232421] border border-[#1E1F1C]/8 dark:border-white/10 text-xs cursor-pointer"
                            >
                              <input
                                type="checkbox"
                                checked={msgAllowed}
                                onChange={() =>
                                  handleToggleSingleMessagePermission(record, m.id)
                                }
                                className="mt-0.5 accent-[#2F5E4E] shrink-0"
                              />
                              <div className="min-w-0 flex-1">
                                <span className="font-medium text-[#1E1F1C] dark:text-[#ECEAE4] mr-2">
                                  {speaker}:
                                </span>
                                <span className="text-[#5D5B55] dark:text-[#A8A49B] line-clamp-2 break-words">
                                  {m.content}
                                </span>
                              </div>
                            </label>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Pagination Bar (visible whenever records exceed PAGE_SIZE) */}
      {totalPages > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#1E1F1C]/8 dark:border-white/10 text-xs">
          <span className="text-[#6E6C66] dark:text-[#9D9A93] font-tabular">
            {p.pageIndicator(safePage, totalPages)}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setCurrentPage((pg) => Math.max(1, pg - 1))}
              className="flex items-center gap-1 px-2.5 py-1 rounded bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/15 disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>{p.prevPage}</span>
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setCurrentPage((pg) => Math.min(totalPages, pg + 1))}
              className="flex items-center gap-1 px-2.5 py-1 rounded bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/15 disabled:opacity-40 cursor-pointer"
            >
              <span>{p.nextPage}</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </section>
  );
};
