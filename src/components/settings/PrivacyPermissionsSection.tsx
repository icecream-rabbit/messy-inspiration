import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  EyeOff,
  Search,
  Shield,
  ShieldOff,
  Trash2,
} from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext';
import { getExternalPlatformLabels } from '../../services/archiveImporter';
import {
  DEFAULT_BUDDY_ID,
  getEffectiveAnnotationStatus,
  isArchiveMessageAuthorisedForBuddy,
  isArchiveWholeAuthorisedForBuddy,
  isResourceAuthorisedForBuddy,
} from '../../services/buddyContextService';
import {
  AiConnectionProfile,
  AnnotationVisibilityMode,
  ArchiveRecord,
  CanvasItem,
  ChatThread,
  ContentStatus,
  CreativeCanvasDoc,
  ExternalAiPlatform,
  MessageAnnotation,
  ResourceBuddyAccess,
} from '../../types/models';

interface PrivacyPermissionsSectionProps {
  archiveRecords: ArchiveRecord[];
  aiConnections: AiConnectionProfile[];
  onUpdateArchiveRecord: (record: ArchiveRecord) => void;
  onBulkUpdateArchiveRecords: (records: ArchiveRecord[]) => void;
  canvasItems?: CanvasItem[];
  creativeCanvases?: CreativeCanvasDoc[];
  chatThreads?: ChatThread[];
  messageAnnotations?: MessageAnnotation[];
  onUpdateCanvasItem?: (item: CanvasItem) => void;
  onUpdateCreativeCanvas?: (canvas: CreativeCanvasDoc) => void;
  onSaveAnnotation?: (ann: MessageAnnotation) => void;
  onDeleteAnnotation?: (id: string) => void;
}

type PermissionTab = 'archive' | 'messy_space' | 'creative_canvas' | 'annotations';
type PermissionStatusFilter = 'all' | 'whole' | 'partial' | 'none';
type ResourcePermFilter = 'all' | 'allowed' | 'blocked';
const PAGE_SIZE = 20;

const ALL_STATUSES: ContentStatus[] = [
  'current',
  'outdated',
  'incorrect',
  'needs_review',
  'unverified',
];

function getRecordPermissionStatus(
  rec: ArchiveRecord,
  targetBuddyId: string
): {
  kind: 'whole' | 'partial' | 'none';
  authorisedCount: number;
  totalMessages: number;
} {
  const msgs = rec.editedMessages ?? rec.rawMessages;
  const access = rec.buddyAccess ?? {
    allowWholeConversation: false,
    messagePermissions: {},
  };

  if (targetBuddyId === '__all__') {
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

  const wholeForBuddy = isArchiveWholeAuthorisedForBuddy(rec, targetBuddyId);
  if (wholeForBuddy) {
    return {
      kind: 'whole',
      authorisedCount: msgs.length,
      totalMessages: msgs.length,
    };
  }
  const authorisedCount = msgs.filter((m) =>
    isArchiveMessageAuthorisedForBuddy(rec, m.id, targetBuddyId)
  ).length;
  return {
    kind: authorisedCount > 0 ? 'partial' : 'none',
    authorisedCount,
    totalMessages: msgs.length,
  };
}

function isResourceAllowedForTarget(
  access: ResourceBuddyAccess | undefined,
  targetBuddyId: string
): boolean {
  if (targetBuddyId === '__all__') {
    return Boolean(access?.allowAllBuddies);
  }
  return isResourceAuthorisedForBuddy(access, targetBuddyId);
}

function buildUpdatedResourceAccess(
  current: ResourceBuddyAccess | undefined,
  targetBuddyId: string,
  grant: boolean
): ResourceBuddyAccess {
  if (targetBuddyId === '__all__') {
    return {
      allowAllBuddies: grant,
      buddyPermissions: {},
    };
  }
  return {
    allowAllBuddies: Boolean(current?.allowAllBuddies),
    buddyPermissions: {
      ...(current?.buddyPermissions ?? {}),
      [targetBuddyId]: grant,
    },
  };
}

export const PrivacyPermissionsSection: React.FC<PrivacyPermissionsSectionProps> = ({
  archiveRecords,
  aiConnections,
  onUpdateArchiveRecord,
  onBulkUpdateArchiveRecords,
  canvasItems = [],
  creativeCanvases = [],
  chatThreads = [],
  messageAnnotations = [],
  onUpdateCanvasItem,
  onUpdateCreativeCanvas,
  onSaveAnnotation,
  onDeleteAnnotation,
}) => {
  const { language, t } = useI18n();
  const p = t.settings.privacy;
  const bc = t.buddyContext;
  const platformLabels = useMemo(
    () => getExternalPlatformLabels(language),
    [language]
  );

  const [activeTab, setActiveTab] = useState<PermissionTab>('archive');
  const [targetBuddyId, setTargetBuddyId] = useState<string>('__all__');
  const [appliedNotice, setAppliedNotice] = useState<string | null>(null);

  // Archive Tab state
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<PermissionStatusFilter>('all');
  const [platformFilter, setPlatformFilter] = useState<'all' | ExternalAiPlatform>('all');
  const [currentPage, setCurrentPage] = useState(1);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [expandedRecordIds, setExpandedRecordIds] = useState<Record<string, boolean>>({});
  const [pendingBulkAction, setPendingBulkAction] = useState<'grant' | 'revoke' | null>(null);

  // Messy Space & Creative Canvas Tab state
  const [resourceSearch, setResourceSearch] = useState('');
  const [resourcePermFilter, setResourcePermFilter] = useState<ResourcePermFilter>('all');
  const [selectedSpaceIds, setSelectedSpaceIds] = useState<string[]>([]);
  const [selectedCanvasIds, setSelectedCanvasIds] = useState<string[]>([]);

  // Annotations Tab state
  const [annSearch, setAnnSearch] = useState('');

  const targetBuddyLabel = useMemo(() => {
    if (targetBuddyId === '__all__') return bc.permissions.allBuddiesOption;
    if (targetBuddyId === DEFAULT_BUDDY_ID) return bc.permissions.defaultBuddyOption;
    const conn = aiConnections.find((c) => c.id === targetBuddyId);
    return conn ? conn.displayName : bc.permissions.defaultBuddyOption;
  }, [targetBuddyId, aiConnections, bc.permissions]);

  const showToast = (msg: string) => {
    setAppliedNotice(msg);
    window.setTimeout(() => setAppliedNotice(null), 4000);
  };

  // -------------------------------------------------------------------------
  // Archive Records Auditing
  // -------------------------------------------------------------------------
  const auditedRecords = useMemo(() => {
    return archiveRecords.map((record) => ({
      record,
      ...getRecordPermissionStatus(record, targetBuddyId),
    }));
  }, [archiveRecords, targetBuddyId]);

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
      const prevAccess = record.buddyAccess ?? {
        allowWholeConversation: false,
        messagePermissions: {},
      };

      if (targetBuddyId === '__all__') {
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
            buddyWholePermissions: undefined,
            buddyMessagePermissions: undefined,
          },
          readPermissions: nextMessagePermissions,
          updatedAt: now,
        };
      }

      const nextBuddyMsgMap: Record<string, boolean> = {};
      if (grant) {
        msgs.forEach((m) => {
          nextBuddyMsgMap[m.id] = true;
        });
      }
      return {
        ...record,
        buddyAccess: {
          ...prevAccess,
          buddyWholePermissions: {
            ...(prevAccess.buddyWholePermissions ?? {}),
            [targetBuddyId]: grant,
          },
          buddyMessagePermissions: {
            ...(prevAccess.buddyMessagePermissions ?? {}),
            [targetBuddyId]: nextBuddyMsgMap,
          },
        },
        updatedAt: now,
      };
    });

    onBulkUpdateArchiveRecords(updatedRecords);
    showToast(p.bulkAppliedNotice(updatedRecords.length));
    setPendingBulkAction(null);
  };

  const handleSetIndividualWholeAccess = (rec: ArchiveRecord, grant: boolean) => {
    const prevAccess = rec.buddyAccess ?? {
      allowWholeConversation: false,
      messagePermissions: {},
    };
    if (targetBuddyId === '__all__') {
      onUpdateArchiveRecord({
        ...rec,
        buddyAccess: {
          allowWholeConversation: grant,
          messagePermissions: {},
          buddyWholePermissions: undefined,
          buddyMessagePermissions: undefined,
        },
        readPermissions: {},
        updatedAt: Date.now(),
      });
      return;
    }

    onUpdateArchiveRecord({
      ...rec,
      buddyAccess: {
        ...prevAccess,
        buddyWholePermissions: {
          ...(prevAccess.buddyWholePermissions ?? {}),
          [targetBuddyId]: grant,
        },
        ...(grant
          ? {}
          : {
              buddyMessagePermissions: {
                ...(prevAccess.buddyMessagePermissions ?? {}),
                [targetBuddyId]: {},
              },
            }),
      },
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

    if (targetBuddyId === '__all__') {
      const nextVal = !Boolean(currentAccess.messagePermissions[msgId]);
      const nextMsgPerms = {
        ...currentAccess.messagePermissions,
        [msgId]: nextVal,
      };
      onUpdateArchiveRecord({
        ...rec,
        buddyAccess: {
          ...currentAccess,
          messagePermissions: nextMsgPerms,
        },
        readPermissions: nextMsgPerms,
        updatedAt: Date.now(),
      });
      return;
    }

    const currentAllowed = isArchiveMessageAuthorisedForBuddy(
      rec,
      msgId,
      targetBuddyId
    );
    const existingPerBuddy = currentAccess.buddyMessagePermissions ?? {};
    onUpdateArchiveRecord({
      ...rec,
      buddyAccess: {
        ...currentAccess,
        buddyMessagePermissions: {
          ...existingPerBuddy,
          [targetBuddyId]: {
            ...(existingPerBuddy[targetBuddyId] ?? {}),
            [msgId]: !currentAllowed,
          },
        },
      },
      updatedAt: Date.now(),
    });
  };

  // -------------------------------------------------------------------------
  // Messy Space & Creative Canvas Filtering + Bulk Controls
  // -------------------------------------------------------------------------
  const filteredSpaceItems = useMemo(() => {
    const q = resourceSearch.trim().toLowerCase();
    return canvasItems.filter((item) => {
      const allowed = isResourceAllowedForTarget(item.buddyAccess, targetBuddyId);
      if (resourcePermFilter === 'allowed' && !allowed) return false;
      if (resourcePermFilter === 'blocked' && allowed) return false;
      if (!q) return true;
      return (
        (item.title || '').toLowerCase().includes(q) ||
        (item.content || '').toLowerCase().includes(q) ||
        (item.fileName || '').toLowerCase().includes(q)
      );
    });
  }, [canvasItems, resourceSearch, resourcePermFilter, targetBuddyId]);

  const filteredCanvases = useMemo(() => {
    const q = resourceSearch.trim().toLowerCase();
    return creativeCanvases.filter((cv) => {
      const allowed = isResourceAllowedForTarget(cv.buddyAccess, targetBuddyId);
      if (resourcePermFilter === 'allowed' && !allowed) return false;
      if (resourcePermFilter === 'blocked' && allowed) return false;
      if (!q) return true;
      return cv.title.toLowerCase().includes(q);
    });
  }, [creativeCanvases, resourceSearch, resourcePermFilter, targetBuddyId]);

  const handleBulkCanvasItems = (grant: boolean) => {
    if (!onUpdateCanvasItem || selectedSpaceIds.length === 0) return;
    const now = Date.now();
    const idSet = new Set(selectedSpaceIds);
    let count = 0;
    for (const item of canvasItems) {
      if (!idSet.has(item.id)) continue;
      onUpdateCanvasItem({
        ...item,
        buddyAccess: buildUpdatedResourceAccess(item.buddyAccess, targetBuddyId, grant),
        updatedAt: now,
      });
      count++;
    }
    if (count > 0) {
      showToast(p.bulkAppliedNotice(count));
    }
  };

  const handleBulkCreativeCanvases = (grant: boolean) => {
    if (!onUpdateCreativeCanvas || selectedCanvasIds.length === 0) return;
    const now = Date.now();
    const idSet = new Set(selectedCanvasIds);
    let count = 0;
    for (const cv of creativeCanvases) {
      if (!idSet.has(cv.id)) continue;
      onUpdateCreativeCanvas({
        ...cv,
        buddyAccess: buildUpdatedResourceAccess(cv.buddyAccess, targetBuddyId, grant),
        updatedAt: now,
      });
      count++;
    }
    if (count > 0) {
      showToast(p.bulkAppliedNotice(count));
    }
  };

  // -------------------------------------------------------------------------
  // Annotations Audit
  // -------------------------------------------------------------------------
  const archiveById = useMemo(
    () => new Map(archiveRecords.map((r) => [r.id, r])),
    [archiveRecords]
  );
  const threadById = useMemo(
    () => new Map(chatThreads.map((th) => [th.id, th])),
    [chatThreads]
  );

  const filteredAnnotations = useMemo(() => {
    const q = annSearch.trim().toLowerCase();
    return [...messageAnnotations]
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .filter((ann) => {
        if (!q) return true;
        const containerTitle =
          ann.targetKind === 'archive_message'
            ? (archiveById.get(ann.containerId)?.editedTitle ??
                archiveById.get(ann.containerId)?.title ??
                '')
            : (threadById.get(ann.containerId)?.title ?? '');
        return (
          ann.content.toLowerCase().includes(q) ||
          containerTitle.toLowerCase().includes(q)
        );
      });
  }, [messageAnnotations, annSearch, archiveById, threadById]);

  return (
    <section className="rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-4 sm:p-6 space-y-5 min-w-0">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
        <div className="w-full sm:w-auto sm:flex-1 min-w-0">
          <h3 className="text-base font-semibold leading-snug text-[#1E1F1C] dark:text-[#ECEAE4] break-words">
            {p.title}
          </h3>
          <p className="text-xs text-[#5D5B55] dark:text-[#A8A49B] leading-relaxed mt-1 break-words">
            {p.desc}
          </p>
        </div>

        <label className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/15 text-xs w-full sm:w-auto sm:shrink-0 sm:max-w-[300px] min-w-0">
          <span className="text-[#6E6C66] dark:text-[#9D9A93] shrink-0 whitespace-nowrap">
            {bc.permissions.targetBuddyLabel}
          </span>
          <select
            value={targetBuddyId}
            onChange={(e) => {
              setTargetBuddyId(e.target.value);
              setPendingBulkAction(null);
            }}
            aria-label={bc.permissions.targetBuddyLabel}
            className="bg-transparent text-xs font-medium text-[#1E1F1C] dark:text-[#ECEAE4] focus:outline-none flex-1 sm:flex-initial sm:max-w-[190px] min-w-0 cursor-pointer"
          >
            <option value="__all__">{bc.permissions.allBuddiesOption}</option>
            <option value={DEFAULT_BUDDY_ID}>{bc.permissions.defaultBuddyOption}</option>
            {aiConnections.map((c) => (
              <option key={c.id} value={c.id}>
                {c.displayName}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="rounded-lg bg-[#EFECE5] dark:bg-[#171816] p-3.5 text-xs text-[#46443F] dark:text-[#C2BEB5] space-y-1">
        <div>• {p.ruleBullet1}</div>
        <div>• {p.ruleBullet2}</div>
        <div>• {p.ruleBullet3}</div>
      </div>

      {/* Unified Source-Type Tabs */}
      <div
        role="tablist"
        aria-label={p.title}
        className="flex flex-wrap items-center gap-1.5 border-b border-[#1E1F1C]/10 dark:border-white/10 pb-2.5"
      >
        {(
          [
            {
              id: 'archive' as PermissionTab,
              label: bc.permissions.tabArchive,
              count: archiveRecords.length,
            },
            {
              id: 'messy_space' as PermissionTab,
              label: bc.permissions.tabMessySpace,
              count: canvasItems.length,
            },
            {
              id: 'creative_canvas' as PermissionTab,
              label: bc.permissions.tabCreativeCanvas,
              count: creativeCanvases.length,
            },
            {
              id: 'annotations' as PermissionTab,
              label: bc.permissions.tabAnnotations,
              count: messageAnnotations.length,
            },
          ]
        ).map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => {
                setActiveTab(tab.id);
                setPendingBulkAction(null);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer font-tabular ${
                isActive
                  ? 'bg-[#2F5E4E] text-white'
                  : 'bg-[#FAF9F5] dark:bg-[#171816] text-[#4F4D47] dark:text-[#C2BEB5] border border-[#1E1F1C]/10 dark:border-white/12 hover:bg-[#EFECE5] dark:hover:bg-white/10'
              }`}
            >
              <span>{tab.label}</span>
              <span className="opacity-75">({tab.count})</span>
            </button>
          );
        })}
      </div>

      {/* Applied Toast */}
      {appliedNotice && (
        <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-lg bg-[#EBF2EF] dark:bg-[#22352E] border border-[#2F5E4E]/25 text-xs text-[#2F5E4E] dark:text-[#88C7B0] font-medium">
          <Check className="w-4 h-4 shrink-0" />
          <span>{appliedNotice}</span>
        </div>
      )}

      {/* TAB 1: External AI Archive & Imports */}
      {activeTab === 'archive' && (
        <div className="space-y-4">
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

          <div className="space-y-2.5">
            {archiveRecords.length === 0 ? (
              <p className="text-xs text-[#6E6C66] dark:text-[#9D9A93] py-2">
                {bc.permissions.emptyArchive}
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
                const wholeAllowed =
                  targetBuddyId === '__all__'
                    ? Boolean(access.allowWholeConversation)
                    : isArchiveWholeAuthorisedForBuddy(record, targetBuddyId);

                return (
                  <div
                    key={record.id}
                    className={`rounded-lg border transition-colors ${
                      isChecked
                        ? 'bg-[#EBF2EF]/55 dark:bg-[#22352E]/45 border-[#2F5E4E]/45'
                        : 'bg-[#FAF9F5] dark:bg-[#171816] border-[#1E1F1C]/10 dark:border-white/12'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 p-3.5">
                      <div className="flex items-start gap-2.5 min-w-0 sm:flex-1 w-full sm:w-auto">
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
                            <span>
                              {bc.contentStatuses[record.contentStatus ?? 'current']}
                            </span>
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

                      <div className="flex flex-wrap items-center gap-1.5 w-full sm:w-auto max-w-full sm:shrink-0 pl-6 sm:pl-0">
                        <select
                          value={record.contentStatus ?? 'current'}
                          onChange={(e) =>
                            onUpdateArchiveRecord({
                              ...record,
                              contentStatus: e.target.value as ContentStatus,
                              contentStatusUpdatedAt: Date.now(),
                              updatedAt: Date.now(),
                            })
                          }
                          aria-label={bc.contentStatusLabel}
                          className="px-2 py-1 text-xs rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4]"
                        >
                          {ALL_STATUSES.map((st) => (
                            <option key={st} value={st}>
                              {bc.contentStatuses[st]}
                            </option>
                          ))}
                        </select>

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

                    {isExpanded && (
                      <div className="px-3.5 pb-3.5 pt-2 border-t border-[#1E1F1C]/8 dark:border-white/10 space-y-2">
                        {wholeAllowed ? (
                          <p className="text-[11px] text-[#5D5B55] dark:text-[#A8A49B]">
                            {p.msgWholeNote}
                          </p>
                        ) : (
                          <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                            {msgs.map((m) => {
                              const msgAllowed =
                                targetBuddyId === '__all__'
                                  ? Boolean(access.messagePermissions[m.id])
                                  : isArchiveMessageAuthorisedForBuddy(
                                      record,
                                      m.id,
                                      targetBuddyId
                                    );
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
        </div>
      )}

      {/* TAB 2: Messy Space Items */}
      {activeTab === 'messy_space' && (
        <div className="space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
            <div className="relative flex items-center sm:col-span-8">
              <Search className="w-3.5 h-3.5 text-[#6E6C66] dark:text-[#9D9A93] absolute left-2.5 pointer-events-none" />
              <input
                type="text"
                value={resourceSearch}
                onChange={(e) => setResourceSearch(e.target.value)}
                placeholder={p.searchPlaceholder}
                aria-label={p.searchAria}
                className="w-full pl-8 pr-3 py-2 text-xs rounded-md bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4] placeholder:text-[#8A8780] focus:outline-none focus:border-[#2F5E4E]"
              />
            </div>

            <select
              value={resourcePermFilter}
              onChange={(e) =>
                setResourcePermFilter(e.target.value as ResourcePermFilter)
              }
              aria-label={p.filterStatusAria}
              className="sm:col-span-4 px-2.5 py-2 text-xs rounded-md bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4]"
            >
              <option value="all">{p.filterAllStatuses}</option>
              <option value="allowed">{bc.permissions.buddyReadOn}</option>
              <option value="blocked">{bc.permissions.buddyReadOff}</option>
            </select>
          </div>

          {selectedSpaceIds.length > 0 && onUpdateCanvasItem && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg bg-[#EBF2EF]/80 dark:bg-[#22352E]/70 border border-[#2F5E4E]/30 text-xs">
              <span className="font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] font-tabular">
                {p.bulkPanelTitle(selectedSpaceIds.length)} ({targetBuddyLabel})
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleBulkCanvasItems(true)}
                  className="px-2.5 py-1 rounded bg-[#2F5E4E] text-white font-medium cursor-pointer"
                >
                  {bc.permissions.grantSelected}
                </button>
                <button
                  type="button"
                  onClick={() => handleBulkCanvasItems(false)}
                  className="px-2.5 py-1 rounded bg-white dark:bg-[#1C1D1B] border border-red-300 dark:border-red-800 text-red-700 dark:text-red-400 font-medium cursor-pointer"
                >
                  {bc.permissions.revokeSelected}
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedSpaceIds([])}
                  className="px-2 py-1 text-[#5D5B55] dark:text-[#A8A49B] cursor-pointer"
                >
                  {p.deselectAllBtn}
                </button>
              </div>
            </div>
          )}

          {filteredSpaceItems.length === 0 ? (
            <p className="text-xs text-[#6E6C66] dark:text-[#9D9A93] py-2">
              {bc.permissions.emptySpace}
            </p>
          ) : (
            <div className="space-y-2">
              {filteredSpaceItems.map((item) => {
                const allowed = isResourceAllowedForTarget(
                  item.buddyAccess,
                  targetBuddyId
                );
                const checked = selectedSpaceIds.includes(item.id);
                return (
                  <div
                    key={item.id}
                    className={`rounded-lg border p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 ${
                      checked
                        ? 'bg-[#EBF2EF]/55 dark:bg-[#22352E]/45 border-[#2F5E4E]/45'
                        : 'bg-[#FAF9F5] dark:bg-[#171816] border-[#1E1F1C]/10 dark:border-white/12'
                    }`}
                  >
                    <div className="flex items-start gap-2.5 min-w-0 sm:flex-1 w-full sm:w-auto">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setSelectedSpaceIds((prev) =>
                            prev.includes(item.id)
                              ? prev.filter((x) => x !== item.id)
                              : [...prev, item.id]
                          )
                        }
                        aria-label={item.title || item.fileName || t.app.unnamedItem}
                        className="mt-0.5 w-4 h-4 accent-[#2F5E4E] cursor-pointer shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] wrap-anywhere">
                          {item.title || item.fileName || t.app.unnamedItem}
                        </div>
                        <div className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93] mt-0.5 truncate">
                          {t.space.cardTypes[item.type]} ·{' '}
                          {bc.contentStatuses[item.contentStatus ?? 'current']}
                        </div>
                      </div>
                    </div>

                    {onUpdateCanvasItem && (
                      <div className="flex flex-wrap items-center gap-1.5 w-full sm:w-auto sm:shrink-0 pl-6 sm:pl-0">
                        <select
                          value={item.contentStatus ?? 'current'}
                          onChange={(e) =>
                            onUpdateCanvasItem({
                              ...item,
                              contentStatus: e.target.value as ContentStatus,
                              contentStatusUpdatedAt: Date.now(),
                              updatedAt: Date.now(),
                            })
                          }
                          aria-label={bc.contentStatusLabel}
                          className="px-2 py-1 text-xs rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4]"
                        >
                          {ALL_STATUSES.map((st) => (
                            <option key={st} value={st}>
                              {bc.contentStatuses[st]}
                            </option>
                          ))}
                        </select>

                        <button
                          type="button"
                          onClick={() =>
                            onUpdateCanvasItem({
                              ...item,
                              buddyAccess: buildUpdatedResourceAccess(
                                item.buddyAccess,
                                targetBuddyId,
                                !allowed
                              ),
                              updatedAt: Date.now(),
                            })
                          }
                          className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border cursor-pointer ${
                            allowed
                              ? 'bg-[#EBF2EF] dark:bg-[#22352E] border-[#2F5E4E]/35 text-[#2F5E4E] dark:text-[#78C4A8]'
                              : 'bg-white dark:bg-[#232421] border-[#1E1F1C]/12 dark:border-white/15 text-[#5D5B55] dark:text-[#A8A49B]'
                          }`}
                        >
                          {allowed ? (
                            <Shield className="w-3.5 h-3.5 shrink-0" />
                          ) : (
                            <ShieldOff className="w-3.5 h-3.5 shrink-0" />
                          )}
                          <span>
                            {allowed
                              ? bc.permissions.buddyReadOn
                              : bc.permissions.buddyReadOff}
                          </span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: Creative Canvas */}
      {activeTab === 'creative_canvas' && (
        <div className="space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
            <div className="relative flex items-center sm:col-span-8">
              <Search className="w-3.5 h-3.5 text-[#6E6C66] dark:text-[#9D9A93] absolute left-2.5 pointer-events-none" />
              <input
                type="text"
                value={resourceSearch}
                onChange={(e) => setResourceSearch(e.target.value)}
                placeholder={p.searchPlaceholder}
                aria-label={p.searchAria}
                className="w-full pl-8 pr-3 py-2 text-xs rounded-md bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4] placeholder:text-[#8A8780] focus:outline-none focus:border-[#2F5E4E]"
              />
            </div>

            <select
              value={resourcePermFilter}
              onChange={(e) =>
                setResourcePermFilter(e.target.value as ResourcePermFilter)
              }
              aria-label={p.filterStatusAria}
              className="sm:col-span-4 px-2.5 py-2 text-xs rounded-md bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4]"
            >
              <option value="all">{p.filterAllStatuses}</option>
              <option value="allowed">{bc.permissions.buddyReadOn}</option>
              <option value="blocked">{bc.permissions.buddyReadOff}</option>
            </select>
          </div>

          {selectedCanvasIds.length > 0 && onUpdateCreativeCanvas && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg bg-[#EBF2EF]/80 dark:bg-[#22352E]/70 border border-[#2F5E4E]/30 text-xs">
              <span className="font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] font-tabular">
                {p.bulkPanelTitle(selectedCanvasIds.length)} ({targetBuddyLabel})
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleBulkCreativeCanvases(true)}
                  className="px-2.5 py-1 rounded bg-[#2F5E4E] text-white font-medium cursor-pointer"
                >
                  {bc.permissions.grantSelected}
                </button>
                <button
                  type="button"
                  onClick={() => handleBulkCreativeCanvases(false)}
                  className="px-2.5 py-1 rounded bg-white dark:bg-[#1C1D1B] border border-red-300 dark:border-red-800 text-red-700 dark:text-red-400 font-medium cursor-pointer"
                >
                  {bc.permissions.revokeSelected}
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedCanvasIds([])}
                  className="px-2 py-1 text-[#5D5B55] dark:text-[#A8A49B] cursor-pointer"
                >
                  {p.deselectAllBtn}
                </button>
              </div>
            </div>
          )}

          {filteredCanvases.length === 0 ? (
            <p className="text-xs text-[#6E6C66] dark:text-[#9D9A93] py-2">
              {bc.permissions.emptyCanvas}
            </p>
          ) : (
            <div className="space-y-2">
              {filteredCanvases.map((cv) => {
                const allowed = isResourceAllowedForTarget(
                  cv.buddyAccess,
                  targetBuddyId
                );
                const checked = selectedCanvasIds.includes(cv.id);
                return (
                  <div
                    key={cv.id}
                    className={`rounded-lg border p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 ${
                      checked
                        ? 'bg-[#EBF2EF]/55 dark:bg-[#22352E]/45 border-[#2F5E4E]/45'
                        : 'bg-[#FAF9F5] dark:bg-[#171816] border-[#1E1F1C]/10 dark:border-white/12'
                    }`}
                  >
                    <div className="flex items-start gap-2.5 min-w-0 sm:flex-1 w-full sm:w-auto">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setSelectedCanvasIds((prev) =>
                            prev.includes(cv.id)
                              ? prev.filter((x) => x !== cv.id)
                              : [...prev, cv.id]
                          )
                        }
                        aria-label={cv.title}
                        className="mt-0.5 w-4 h-4 accent-[#2F5E4E] cursor-pointer shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] wrap-anywhere">
                          {cv.title}
                        </div>
                        <div className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93] mt-0.5 font-tabular">
                          {cv.elements.length} ·{' '}
                          {bc.contentStatuses[cv.contentStatus ?? 'current']}
                        </div>
                      </div>
                    </div>

                    {onUpdateCreativeCanvas && (
                      <div className="flex flex-wrap items-center gap-1.5 w-full sm:w-auto sm:shrink-0 pl-6 sm:pl-0">
                        <select
                          value={cv.contentStatus ?? 'current'}
                          onChange={(e) =>
                            onUpdateCreativeCanvas({
                              ...cv,
                              contentStatus: e.target.value as ContentStatus,
                              contentStatusUpdatedAt: Date.now(),
                              updatedAt: Date.now(),
                            })
                          }
                          aria-label={bc.contentStatusLabel}
                          className="px-2 py-1 text-xs rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4]"
                        >
                          {ALL_STATUSES.map((st) => (
                            <option key={st} value={st}>
                              {bc.contentStatuses[st]}
                            </option>
                          ))}
                        </select>

                        <button
                          type="button"
                          onClick={() =>
                            onUpdateCreativeCanvas({
                              ...cv,
                              buddyAccess: buildUpdatedResourceAccess(
                                cv.buddyAccess,
                                targetBuddyId,
                                !allowed
                              ),
                              updatedAt: Date.now(),
                            })
                          }
                          className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border cursor-pointer ${
                            allowed
                              ? 'bg-[#EBF2EF] dark:bg-[#22352E] border-[#2F5E4E]/35 text-[#2F5E4E] dark:text-[#78C4A8]'
                              : 'bg-white dark:bg-[#232421] border-[#1E1F1C]/12 dark:border-white/15 text-[#5D5B55] dark:text-[#A8A49B]'
                          }`}
                        >
                          {allowed ? (
                            <Shield className="w-3.5 h-3.5 shrink-0" />
                          ) : (
                            <ShieldOff className="w-3.5 h-3.5 shrink-0" />
                          )}
                          <span>
                            {allowed
                              ? bc.permissions.buddyReadOn
                              : bc.permissions.buddyReadOff}
                          </span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: Message Annotations */}
      {activeTab === 'annotations' && (
        <div className="space-y-3.5">
          <div className="relative flex items-center">
            <Search className="w-3.5 h-3.5 text-[#6E6C66] dark:text-[#9D9A93] absolute left-2.5 pointer-events-none" />
            <input
              type="text"
              value={annSearch}
              onChange={(e) => setAnnSearch(e.target.value)}
              placeholder={p.searchPlaceholder}
              aria-label={p.searchAria}
              className="w-full pl-8 pr-3 py-2 text-xs rounded-md bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4] placeholder:text-[#8A8780] focus:outline-none focus:border-[#2F5E4E]"
            />
          </div>

          {filteredAnnotations.length === 0 ? (
            <p className="text-xs text-[#6E6C66] dark:text-[#9D9A93] py-2">
              {bc.permissions.emptyAnnotations}
            </p>
          ) : (
            <div className="space-y-2">
              {filteredAnnotations.map((ann) => {
                const effStatus = getEffectiveAnnotationStatus(ann);
                const archiveParent =
                  ann.targetKind === 'archive_message'
                    ? archiveById.get(ann.containerId)
                    : undefined;
                const threadParent =
                  ann.targetKind === 'chat_message'
                    ? threadById.get(ann.containerId)
                    : undefined;
                const containerTitle =
                  ann.targetKind === 'archive_message'
                    ? (archiveParent?.editedTitle ??
                        archiveParent?.title ??
                        ann.containerId)
                    : (threadParent?.title ?? ann.containerId);

                const parentAuthorised =
                  ann.targetKind === 'archive_message' && archiveParent
                    ? isArchiveMessageAuthorisedForBuddy(
                        archiveParent,
                        ann.messageId,
                        targetBuddyId === '__all__' ? DEFAULT_BUDDY_ID : targetBuddyId
                      )
                    : ann.targetKind === 'chat_message' && threadParent
                      ? isResourceAuthorisedForBuddy(
                          threadParent.buddyAccess,
                          targetBuddyId === '__all__' ? DEFAULT_BUDDY_ID : targetBuddyId
                        )
                      : false;

                return (
                  <div
                    key={ann.id}
                    className="rounded-lg border border-[#1E1F1C]/10 dark:border-white/12 bg-[#FAF9F5] dark:bg-[#171816] p-3.5 space-y-2"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs">
                      <div className="min-w-0 sm:flex-1 w-full sm:w-auto">
                        <div className="font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] wrap-anywhere">
                          {containerTitle}
                        </div>
                        <div className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93] mt-0.5 flex flex-wrap items-center gap-x-1.5">
                          <span>{bc.annotations.categories[ann.category]}</span>
                          <span aria-hidden="true">·</span>
                          <span>{bc.contentStatuses[effStatus]}</span>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1">
                            {ann.visibilityMode === 'private' ? (
                              <EyeOff className="w-3 h-3 shrink-0" />
                            ) : (
                              <Shield className="w-3 h-3 shrink-0" />
                            )}
                            <span>{bc.annotations.visibilities[ann.visibilityMode]}</span>
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 w-full sm:w-auto sm:shrink-0">
                        {onSaveAnnotation && (
                          <>
                            <select
                              value={ann.visibilityMode}
                              onChange={(e) =>
                                onSaveAnnotation({
                                  ...ann,
                                  visibilityMode: e.target
                                    .value as AnnotationVisibilityMode,
                                  updatedAt: Date.now(),
                                })
                              }
                              aria-label={bc.annotations.visibilityLabel}
                              className="px-2 py-1 text-xs rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4]"
                            >
                              <option value="inherit">
                                {bc.annotations.visibilities.inherit}
                              </option>
                              <option value="private">
                                {bc.annotations.visibilities.private}
                              </option>
                              <option value="custom">
                                {bc.annotations.visibilities.custom}
                              </option>
                            </select>

                            <select
                              value={effStatus}
                              onChange={(e) =>
                                onSaveAnnotation({
                                  ...ann,
                                  contentStatus: e.target.value as ContentStatus,
                                  updatedAt: Date.now(),
                                })
                              }
                              aria-label={bc.contentStatusLabel}
                              className="px-2 py-1 text-xs rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4]"
                            >
                              {ALL_STATUSES.map((st) => (
                                <option key={st} value={st}>
                                  {bc.contentStatuses[st]}
                                </option>
                              ))}
                            </select>
                          </>
                        )}

                        {onDeleteAnnotation && (
                          <button
                            type="button"
                            onClick={() => onDeleteAnnotation(ann.id)}
                            aria-label={bc.annotations.deleteNote}
                            className="p-1.5 text-[#6E6C66] hover:text-red-700 dark:hover:text-red-400 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    <p className="text-xs leading-relaxed text-[#2D2E2A] dark:text-[#ECEAE4] whitespace-pre-wrap wrap-anywhere">
                      {ann.content}
                    </p>

                    {ann.visibilityMode !== 'private' && !parentAuthorised && (
                      <p className="text-[11px] text-[#8C6D3F] dark:text-[#D9B675]">
                        {bc.annotations.parentBlockedHint}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
