import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  Cpu,
  Edit3,
  FileText,
  History,
  Image as ImageIcon,
  Layers,
  Lock,
  MessageSquare,
  Plus,
  RefreshCw,
  Settings,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  AiConnectionProfile,
  AiFeatureRouting,
  AiSummaryRecord,
  ArchiveRecord,
  CanvasItem,
  ChatThread,
  SelectableSummarySource,
  SummaryEpistemicType,
  SummarySectionKey,
  SummarySourceKind,
  SummarySourceSnapshot,
  SummaryStatement,
} from '../../types/models';
import {
  collectSelectableSummarySources,
  generateGroundedAiSummary,
  getConfiguredSummaryConnections,
  getPreferredSummaryConnection,
  SUMMARY_SECTION_META,
} from '../../services/aiSummaryService';
import { formatFullDateTime, formatRelativeOrDate } from '../../utils/formatters';

interface CreativeAiSummaryModeProps {
  canvasItems: CanvasItem[];
  chatThreads: ChatThread[];
  archiveRecords: ArchiveRecord[];
  aiConnections: AiConnectionProfile[];
  aiFeatureRouting: AiFeatureRouting[];
  aiSummaries: AiSummaryRecord[];
  onSaveSummary: (summary: AiSummaryRecord) => void;
  onDeleteSummary: (id: string) => void;
  onNavigateToSettings: () => void;
}

const SOURCE_GROUP_META: Array<{
  kind: SummarySourceKind;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { kind: 'canvas_note', label: 'Messy Space 筆記與網址', icon: FileText },
  { kind: 'canvas_document', label: '已上傳文件', icon: Layers },
  { kind: 'canvas_image', label: '圖片說明與文字', icon: ImageIcon },
  { kind: 'buddy_chat', label: 'Chat with Buddies 對話', icon: MessageSquare },
  { kind: 'external_archive', label: '外部 AI 對話紀錄庫（僅限已授權）', icon: BookOpen },
];

const EPISTEMIC_LABELS: Record<
  SummaryEpistemicType,
  { label: string; textClass: string; borderClass: string }
> = {
  fact: {
    label: '來源事實依據',
    textClass: 'text-[#2F5E4E] dark:text-[#78C4A8]',
    borderClass: 'border-[#2F5E4E]/25 dark:border-[#78C4A8]/25',
  },
  ai_interpretation: {
    label: 'AI 推論與解讀',
    textClass: 'text-[#8C6D3F] dark:text-[#D9B675]',
    borderClass: 'border-[#8C6D3F]/25 dark:border-[#D9B675]/25',
  },
  unknown: {
    label: '資料不足／尚未確定',
    textClass: 'text-[#6E6C66] dark:text-[#9D9A93]',
    borderClass: 'border-[#1E1F1C]/15 dark:border-white/15',
  },
};

export const CreativeAiSummaryMode: React.FC<CreativeAiSummaryModeProps> = ({
  canvasItems,
  chatThreads,
  archiveRecords,
  aiConnections,
  aiFeatureRouting,
  aiSummaries,
  onSaveSummary,
  onDeleteSummary,
  onNavigateToSettings,
}) => {
  const selectableSources = useMemo(
    () =>
      collectSelectableSummarySources(canvasItems, chatThreads, archiveRecords),
    [canvasItems, chatThreads, archiveRecords]
  );

  const configuredConnections = useMemo(
    () => getConfiguredSummaryConnections(aiConnections),
    [aiConnections]
  );

  const preferredConnection = useMemo(
    () => getPreferredSummaryConnection(aiConnections, aiFeatureRouting),
    [aiConnections, aiFeatureRouting]
  );

  const [selectedConnectionId, setSelectedConnectionId] = useState<string>(
    preferredConnection?.id ?? ''
  );

  useEffect(() => {
    if (
      configuredConnections.length > 0 &&
      !configuredConnections.some((c) => c.id === selectedConnectionId)
    ) {
      setSelectedConnectionId(
        preferredConnection?.id ?? configuredConnections[0].id
      );
    } else if (configuredConnections.length === 0) {
      setSelectedConnectionId('');
    }
  }, [configuredConnections, preferredConnection, selectedConnectionId]);

  const activeConnection = useMemo(
    () =>
      configuredConnections.find((c) => c.id === selectedConnectionId) ?? null,
    [configuredConnections, selectedConnectionId]
  );

  // Active viewed summary version
  const [activeSummaryId, setActiveSummaryId] = useState<string>(
    aiSummaries[0]?.id ?? ''
  );

  useEffect(() => {
    if (
      aiSummaries.length > 0 &&
      !aiSummaries.some((s) => s.id === activeSummaryId)
    ) {
      setActiveSummaryId(aiSummaries[0].id);
    }
  }, [aiSummaries, activeSummaryId]);

  const activeSummary = useMemo(
    () => aiSummaries.find((s) => s.id === activeSummaryId) ?? null,
    [aiSummaries, activeSummaryId]
  );

  // Selected source IDs (explicitly controlled by user; never auto-includes unauthorised items)
  const [selectedSourceIds, setSelectedSourceIds] = useState<string[]>([]);
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({
    canvas_note: true,
    canvas_document: true,
    canvas_image: true,
    buddy_chat: true,
    external_archive: true,
  });

  // Mobile/Tablet & Side Panel state
  const [leftTab, setLeftTab] = useState<'sources' | 'versions'>('sources');
  const [mobileViewTab, setMobileViewTab] = useState<
    'sources' | 'summary' | 'versions'
  >(aiSummaries.length > 0 ? 'summary' : 'sources');

  // Generation state
  const [isGenerating, setIsGenerating] = useState(false);
  const [generationError, setGenerationError] = useState<string | null>(null);
  const [versionNotice, setVersionNotice] = useState<string | null>(null);

  // Editing state (edits apply ONLY to the summary record, never original sources)
  const [isEditingSummary, setIsEditingSummary] = useState(false);
  const [draftSummary, setDraftSummary] = useState<AiSummaryRecord | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Citation Inspector drawer state
  const [inspectedCitation, setInspectedCitation] = useState<{
    snapshot: SummarySourceSnapshot;
    quote: string;
  } | null>(null);

  // Sync selectedSourceIds when switching versions if user clicks "載入此版本的來源組合"
  const loadSourcesFromSummary = (summary: AiSummaryRecord) => {
    const availableIds = new Set(
      selectableSources.filter((s) => s.isAuthorised).map((s) => s.sourceId)
    );
    setSelectedSourceIds(
      summary.sourceSnapshots
        .map((snap) => snap.sourceId)
        .filter((id) => availableIds.has(id))
    );
  };

  const toggleSource = (source: SelectableSummarySource) => {
    if (!source.isAuthorised) return;
    setSelectedSourceIds((prev) =>
      prev.includes(source.sourceId)
        ? prev.filter((id) => id !== source.sourceId)
        : [...prev, source.sourceId]
    );
  };

  const authorisedSelectableSources = useMemo(
    () => selectableSources.filter((s) => s.isAuthorised),
    [selectableSources]
  );

  const selectedSources = useMemo(
    () =>
      authorisedSelectableSources.filter((s) =>
        selectedSourceIds.includes(s.sourceId)
      ),
    [authorisedSelectableSources, selectedSourceIds]
  );

  const handleSelectAllAuthorised = () => {
    setSelectedSourceIds(
      authorisedSelectableSources
        .filter((s) => s.excerptText.trim().length > 0)
        .map((s) => s.sourceId)
    );
  };

  const handleClearSources = () => {
    setSelectedSourceIds([]);
  };

  const handleGenerateSummary = async (asRegeneration: boolean) => {
    if (!activeConnection) return;
    setGenerationError(null);
    setVersionNotice(null);
    setIsGenerating(true);

    try {
      const hadEditedCurrent = Boolean(asRegeneration && activeSummary?.isUserEdited);
      const editedTitleSnapshot = activeSummary?.title;

      const newSummary = await generateGroundedAiSummary({
        selectedSources,
        connection: activeConnection,
        existingSummaries: aiSummaries,
        parentSummaryId: asRegeneration ? activeSummary?.id : undefined,
      });

      onSaveSummary(newSummary);
      setActiveSummaryId(newSummary.id);
      setIsEditingSummary(false);
      setDraftSummary(null);
      setMobileViewTab('summary');

      if (hadEditedCurrent) {
        setVersionNotice(
          `已完整保留你手動編輯的「${editedTitleSnapshot}」，本次重新整理已另存為新版本 v${newSummary.versionNumber}。`
        );
      } else {
        setVersionNotice(
          `已根據 ${newSummary.sourceSnapshots.length} 項來源產生「${newSummary.title}」（v${newSummary.versionNumber}）。`
        );
      }
      window.setTimeout(() => setVersionNotice(null), 6000);
    } catch (err) {
      setGenerationError(
        err instanceof Error ? err.message : '產生 AI 摘要時發生未知錯誤。'
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const startEditingSummary = () => {
    if (!activeSummary) return;
    setDraftSummary(JSON.parse(JSON.stringify(activeSummary)) as AiSummaryRecord);
    setIsEditingSummary(true);
  };

  const cancelEditingSummary = () => {
    setIsEditingSummary(false);
    setDraftSummary(null);
  };

  const saveEditedSummary = () => {
    if (!draftSummary) return;
    const now = Date.now();
    const updated: AiSummaryRecord = {
      ...draftSummary,
      title: draftSummary.title.trim() || `AI 摘要 v${draftSummary.versionNumber}`,
      isUserEdited: true,
      userEditedAt: now,
      updatedAt: now,
    };
    onSaveSummary(updated);
    setIsEditingSummary(false);
    setDraftSummary(null);
    setVersionNotice('已儲存你的手動修訂內容，原始筆記與對話資料完全未受影響。');
    window.setTimeout(() => setVersionNotice(null), 4000);
  };

  const updateDraftStatement = (
    sectionKey: SummarySectionKey,
    stmtId: string,
    patch: Partial<SummaryStatement>
  ) => {
    if (!draftSummary) return;
    setDraftSummary({
      ...draftSummary,
      sections: {
        ...draftSummary.sections,
        [sectionKey]: draftSummary.sections[sectionKey].map((st) =>
          st.id === stmtId ? { ...st, ...patch } : st
        ),
      },
    });
  };

  const addDraftStatement = (sectionKey: SummarySectionKey) => {
    if (!draftSummary) return;
    const nextStmt: SummaryStatement = {
      id: `stmt_user_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      text: '',
      epistemicType: 'ai_interpretation',
      citations: [],
    };
    setDraftSummary({
      ...draftSummary,
      sections: {
        ...draftSummary.sections,
        [sectionKey]: [...draftSummary.sections[sectionKey], nextStmt],
      },
    });
  };

  const removeDraftStatement = (sectionKey: SummarySectionKey, stmtId: string) => {
    if (!draftSummary) return;
    setDraftSummary({
      ...draftSummary,
      sections: {
        ...draftSummary.sections,
        [sectionKey]: draftSummary.sections[sectionKey].filter(
          (st) => st.id !== stmtId
        ),
      },
    });
  };

  const openCitationInspector = (
    sourceSnapshots: SummarySourceSnapshot[],
    sourceId: string,
    quote: string
  ) => {
    const snapshot = sourceSnapshots.find((s) => s.sourceId === sourceId);
    if (!snapshot) return;
    setInspectedCitation({ snapshot, quote });
  };

  const renderedSummary = isEditingSummary && draftSummary ? draftSummary : activeSummary;

  const renderSourceSelectorPanel = () => (
    <div className="flex flex-col h-full min-h-0">
      <div className="p-3.5 border-b border-[#1E1F1C]/8 dark:border-white/10 space-y-2.5 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
            選取整理來源（已選 {selectedSources.length} 項）
          </span>
          <div className="flex items-center gap-2 text-[11px]">
            <button
              type="button"
              onClick={handleSelectAllAuthorised}
              className="text-[#2F5E4E] dark:text-[#78C4A8] hover:underline cursor-pointer"
            >
              全選可用
            </button>
            <span className="text-[#1E1F1C]/20 dark:text-white/20">|</span>
            <button
              type="button"
              onClick={handleClearSources}
              className="text-[#6E6C66] dark:text-[#9D9A93] hover:underline cursor-pointer"
            >
              清空
            </button>
          </div>
        </div>

        <p className="text-[11px] leading-relaxed text-[#6E6C66] dark:text-[#9D9A93]">
          僅會分析你明確勾選的內容。外部 AI 紀錄需先於「AI 對話紀錄庫」授權讀取才會開放選取。
        </p>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-3">
        {SOURCE_GROUP_META.map((group) => {
          const items = selectableSources.filter((s) => s.kind === group.kind);
          const Icon = group.icon;
          const isExpanded = expandedGroups[group.kind] ?? true;
          const checkedCount = items.filter((s) =>
            selectedSourceIds.includes(s.sourceId)
          ).length;

          return (
            <div
              key={group.kind}
              className="rounded-lg bg-white dark:bg-[#232421] border border-[#1E1F1C]/8 dark:border-white/10 overflow-hidden"
            >
              <button
                type="button"
                onClick={() =>
                  setExpandedGroups((prev) => ({
                    ...prev,
                    [group.kind]: !isExpanded,
                  }))
                }
                className="w-full flex items-center justify-between gap-2 px-3 py-2 text-left bg-[#FAF9F5] dark:bg-[#1C1D1B] hover:bg-[#EFECE5]/60 dark:hover:bg-white/5 cursor-pointer"
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  {isExpanded ? (
                    <ChevronDown className="w-3.5 h-3.5 text-[#6E6C66] shrink-0" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5 text-[#6E6C66] shrink-0" />
                  )}
                  <Icon className="w-3.5 h-3.5 text-[#2F5E4E] dark:text-[#78C4A8] shrink-0" />
                  <span className="text-xs font-medium text-[#1E1F1C] dark:text-[#ECEAE4] truncate">
                    {group.label}
                  </span>
                </div>
                <span className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93] font-tabular shrink-0">
                  {checkedCount}/{items.length}
                </span>
              </button>

              {isExpanded && (
                <div className="divide-y divide-[#1E1F1C]/6 dark:divide-white/8">
                  {items.length === 0 ? (
                    <div className="px-3 py-2.5 text-[11px] text-[#8A8780]">
                      目前沒有此類來源
                    </div>
                  ) : (
                    items.map((src) => {
                      const checked = selectedSourceIds.includes(src.sourceId);
                      return (
                        <label
                          key={src.sourceId}
                          className={`flex items-start gap-2.5 px-3 py-2 text-xs transition-colors ${
                            src.isAuthorised
                              ? 'cursor-pointer hover:bg-[#FAF9F5] dark:hover:bg-white/5'
                              : 'opacity-65 cursor-not-allowed bg-[#FAF9F5]/60 dark:bg-[#171816]/60'
                          }`}
                        >
                          {src.isAuthorised ? (
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleSource(src)}
                              className="mt-0.5 accent-[#2F5E4E] shrink-0"
                            />
                          ) : (
                            <Lock
                              className="w-3.5 h-3.5 text-[#8A8780] mt-0.5 shrink-0"
                              aria-label="未授權"
                            />
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="font-medium text-[#1E1F1C] dark:text-[#ECEAE4] truncate">
                              {src.title}
                            </div>
                            <div className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93] truncate">
                              {src.isAuthorised ? src.subtitle : src.lockReason}
                            </div>
                          </div>
                        </label>
                      );
                    })
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Generate Action Footer */}
      <div className="p-3.5 border-t border-[#1E1F1C]/10 dark:border-white/10 bg-[#FAF9F5] dark:bg-[#1C1D1B] space-y-2 shrink-0">
        <button
          type="button"
          disabled={
            isGenerating || !activeConnection || selectedSources.length === 0
          }
          onClick={() => void handleGenerateSummary(Boolean(activeSummary))}
          className="w-full flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-[#2F5E4E] hover:bg-[#264D40] text-white disabled:opacity-40 transition-colors cursor-pointer"
        >
          {isGenerating ? (
            <>
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              <span>正在分析已選取來源⋯</span>
            </>
          ) : activeSummary ? (
            <>
              <RefreshCw className="w-3.5 h-3.5" />
              <span>重新產生新版本摘要（{selectedSources.length} 項來源）</span>
            </>
          ) : (
            <>
              <Sparkles className="w-3.5 h-3.5" />
              <span>產生 AI 摘要（{selectedSources.length} 項來源）</span>
            </>
          )}
        </button>
        {activeSummary?.isUserEdited && (
          <p className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93] leading-snug">
            重新產生將會建立新版本，不會覆蓋你目前的編輯內容。
          </p>
        )}
      </div>
    </div>
  );

  const renderVersionsPanel = () => (
    <div className="flex flex-col h-full min-h-0">
      <div className="p-3.5 border-b border-[#1E1F1C]/8 dark:border-white/10 shrink-0">
        <div className="text-xs font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
          摘要版本紀錄（共 {aiSummaries.length} 版）
        </div>
        <p className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93] mt-0.5">
          每次重新產生皆會保留舊版本與手動修訂內容，獨立儲存於本機。
        </p>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-[#1E1F1C]/6 dark:divide-white/8">
        {aiSummaries.length === 0 ? (
          <div className="p-6 text-center text-xs text-[#6E6C66] dark:text-[#9D9A93]">
            尚未建立任何 AI 摘要版本。請先於「來源選取」勾選素材並產生摘要。
          </div>
        ) : (
          aiSummaries.map((ver) => {
            const isActive = activeSummary?.id === ver.id;
            return (
              <div
                key={ver.id}
                className={`p-3.5 transition-colors ${
                  isActive
                    ? 'bg-[#EBF2EF]/75 dark:bg-[#22352E]'
                    : 'hover:bg-white dark:hover:bg-white/5'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveSummaryId(ver.id);
                      setIsEditingSummary(false);
                      setDraftSummary(null);
                      setMobileViewTab('summary');
                    }}
                    className="flex-1 min-w-0 text-left cursor-pointer"
                  >
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] font-medium text-[#2F5E4E] dark:text-[#78C4A8] font-tabular shrink-0">
                        v{ver.versionNumber}
                      </span>
                      <span className="text-xs font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] truncate">
                        {ver.title}
                      </span>
                    </div>
                    <div className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93] mt-1 font-tabular">
                      {ver.sourceSnapshots.length} 項來源 · {ver.modelLabel}
                    </div>
                    <div className="text-[11px] text-[#8A8780] mt-0.5 font-tabular">
                      {formatFullDateTime(ver.updatedAt)}
                      {ver.isUserEdited ? ' · 已手動編輯' : ''}
                    </div>
                  </button>

                  <div className="flex items-center gap-1 shrink-0">
                    {confirmDeleteId === ver.id ? (
                      <div className="flex items-center gap-1 text-[11px]">
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteSummary(ver.id);
                            setConfirmDeleteId(null);
                          }}
                          className="px-2 py-0.5 rounded bg-red-700 text-white cursor-pointer"
                        >
                          刪除
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2 py-0.5 rounded bg-white dark:bg-[#232421] border border-[#1E1F1C]/15 dark:border-white/15 cursor-pointer"
                        >
                          取消
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(ver.id)}
                        aria-label="刪除此摘要版本"
                        className="p-1 text-[#8A8780] hover:text-red-700 dark:hover:text-red-400 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="mt-2">
                  <button
                    type="button"
                    onClick={() => {
                      loadSourcesFromSummary(ver);
                      setLeftTab('sources');
                      setMobileViewTab('sources');
                    }}
                    className="text-[11px] text-[#2F5E4E] dark:text-[#78C4A8] hover:underline cursor-pointer"
                  >
                    帶入此版本的來源組合
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[#F6F5F0] dark:bg-[#161715]">
      {/* AI Connection Status & Picker Bar */}
      <div className="px-4 sm:px-6 py-3 bg-[#FAF9F5] dark:bg-[#1C1D1B] border-b border-[#1E1F1C]/10 dark:border-white/10 shrink-0">
        {configuredConnections.length === 0 ? (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg bg-[#EFECE5] dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 px-4 py-3">
            <div className="flex items-start gap-2.5">
              <Cpu className="w-4 h-4 text-[#8C6D3F] dark:text-[#D9B675] mt-0.5 shrink-0" />
              <div className="text-xs leading-relaxed text-[#46443F] dark:text-[#C2BEB5]">
                <span className="font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                  模式二需要已設定的 AI 連線：
                </span>
                本系統不預設任何 AI 服務廠商，也不會以模擬文字偽裝成來源分析。請先至「設定 → AI 連線設定」填入端點並啟用服務後即可使用。
              </div>
            </div>
            <button
              type="button"
              onClick={onNavigateToSettings}
              className="flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-[#2F5E4E] hover:bg-[#264D40] text-white cursor-pointer shrink-0"
            >
              <Settings className="w-3.5 h-3.5" />
              <span>前往設定 AI 連線</span>
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <Cpu className="w-3.5 h-3.5 text-[#2F5E4E] dark:text-[#78C4A8] shrink-0" />
              <span className="text-[#5D5B55] dark:text-[#A8A49B]">
                使用設定中的 AI 連線：
              </span>
              <select
                value={selectedConnectionId}
                onChange={(e) => setSelectedConnectionId(e.target.value)}
                aria-label="選擇 AI 連線設定"
                className="px-2.5 py-1 text-xs rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/15 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4]"
              >
                {configuredConnections.map((conn) => (
                  <option key={conn.id} value={conn.id}>
                    {conn.displayName}
                    {conn.modelIdentifier ? ` (${conn.modelIdentifier})` : ''}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={onNavigateToSettings}
              className="text-xs text-[#6E6C66] dark:text-[#9D9A93] hover:text-[#1E1F1C] dark:hover:text-white underline cursor-pointer"
            >
              管理 AI 連線設定
            </button>
          </div>
        )}
      </div>

      {/* Mobile & Tablet Switcher (< lg) */}
      <div className="lg:hidden px-4 py-2 bg-[#FAF9F5] dark:bg-[#1C1D1B] border-b border-[#1E1F1C]/10 dark:border-white/10 flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={() => setMobileViewTab('sources')}
          className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
            mobileViewTab === 'sources'
              ? 'bg-[#2F5E4E] text-white'
              : 'bg-[#EFECE5] dark:bg-[#232421] text-[#4F4D47] dark:text-[#C2BEB5]'
          }`}
        >
          來源選取 ({selectedSources.length})
        </button>
        <button
          type="button"
          onClick={() => setMobileViewTab('summary')}
          className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
            mobileViewTab === 'summary'
              ? 'bg-[#2F5E4E] text-white'
              : 'bg-[#EFECE5] dark:bg-[#232421] text-[#4F4D47] dark:text-[#C2BEB5]'
          }`}
        >
          摘要內容
        </button>
        <button
          type="button"
          onClick={() => setMobileViewTab('versions')}
          className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
            mobileViewTab === 'versions'
              ? 'bg-[#2F5E4E] text-white'
              : 'bg-[#EFECE5] dark:bg-[#232421] text-[#4F4D47] dark:text-[#C2BEB5]'
          }`}
        >
          版本紀錄 ({aiSummaries.length})
        </button>
      </div>

      {/* Alerts */}
      {generationError && (
        <div className="px-6 py-2.5 bg-red-50 dark:bg-red-950/40 border-b border-red-200 dark:border-red-900 text-xs text-red-900 dark:text-red-200 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{generationError}</span>
          </div>
          <button
            type="button"
            onClick={() => setGenerationError(null)}
            aria-label="關閉錯誤訊息"
            className="cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {versionNotice && (
        <div className="px-6 py-2.5 bg-[#EBF2EF] dark:bg-[#22352E] border-b border-[#2F5E4E]/20 text-xs text-[#2F5E4E] dark:text-[#88C7B0] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2">
            <Check className="w-4 h-4 shrink-0" />
            <span>{versionNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setVersionNotice(null)}
            aria-label="關閉提示"
            className="cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main Split Workspace */}
      <div className="flex-1 min-h-0 flex">
        {/* Desktop Left Panel (Sources & Versions) */}
        <aside className="hidden lg:flex w-[340px] xl:w-[370px] shrink-0 border-r border-[#1E1F1C]/10 dark:border-white/10 bg-[#FAF9F5] dark:bg-[#1C1D1B] flex-col min-h-0">
          <div className="p-2.5 border-b border-[#1E1F1C]/8 dark:border-white/10 shrink-0">
            <div className="flex items-center gap-1 p-1 rounded-lg bg-[#EFECE5] dark:bg-[#171816]">
              <button
                type="button"
                onClick={() => setLeftTab('sources')}
                className={`flex-1 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  leftTab === 'sources'
                    ? 'bg-white dark:bg-[#2A2C29] text-[#1E1F1C] dark:text-[#ECEAE4] shadow-xs'
                    : 'text-[#5D5B55] dark:text-[#9D9A93]'
                }`}
              >
                來源選取 ({selectedSources.length})
              </button>
              <button
                type="button"
                onClick={() => setLeftTab('versions')}
                className={`flex-1 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  leftTab === 'versions'
                    ? 'bg-white dark:bg-[#2A2C29] text-[#1E1F1C] dark:text-[#ECEAE4] shadow-xs'
                    : 'text-[#5D5B55] dark:text-[#9D9A93]'
                }`}
              >
                版本紀錄 ({aiSummaries.length})
              </button>
            </div>
          </div>

          <div className="flex-1 min-h-0">
            {leftTab === 'sources' ? renderSourceSelectorPanel() : renderVersionsPanel()}
          </div>
        </aside>

        {/* Mobile/Tablet Views for Sources & Versions */}
        {mobileViewTab === 'sources' && (
          <div className="lg:hidden flex-1 min-h-0 bg-[#FAF9F5] dark:bg-[#1C1D1B]">
            {renderSourceSelectorPanel()}
          </div>
        )}

        {mobileViewTab === 'versions' && (
          <div className="lg:hidden flex-1 min-h-0 bg-[#FAF9F5] dark:bg-[#1C1D1B]">
            {renderVersionsPanel()}
          </div>
        )}

        {/* Right / Main Summary Reader & Editor Pane */}
        <div
          className={`${
            mobileViewTab === 'summary' ? 'flex' : 'hidden lg:flex'
          } flex-1 min-w-0 flex-col min-h-0`}
        >
          {!renderedSummary ? (
            <div className="flex-1 flex items-center justify-center p-6">
              <div className="max-w-md text-center space-y-3 rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-6">
                <BookOpen className="w-7 h-7 text-[#2F5E4E] dark:text-[#78C4A8] mx-auto" />
                <h3 className="text-base font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                  尚未產生 AI 來源摘要
                </h3>
                <p className="text-xs leading-relaxed text-[#5D5B55] dark:text-[#A8A49B]">
                  在左側明確勾選想整理的畫布筆記、上傳文件、圖片說明、夥伴對話或已授權的外部紀錄，即可彙整為附帶原文引用的結構化摘要，不會改動你的原始素材或模式一的手動整理內容。
                </p>
              </div>
            </div>
          ) : (
            <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 py-6">
              <div className="max-w-4xl mx-auto space-y-6">
                {/* Summary Header Card */}
                <section className="rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-5 sm:p-6 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#6E6C66] dark:text-[#9D9A93] font-tabular mb-1.5">
                        <span className="font-semibold text-[#2F5E4E] dark:text-[#78C4A8]">
                          版本 v{renderedSummary.versionNumber}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{renderedSummary.modelLabel}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          更新於 {formatRelativeOrDate(renderedSummary.updatedAt)}
                        </span>
                        {renderedSummary.isUserEdited && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-[#8C6D3F] dark:text-[#D9B675] font-medium">
                              已手動修訂
                            </span>
                          </>
                        )}
                      </div>

                      {isEditingSummary ? (
                        <input
                          type="text"
                          value={renderedSummary.title}
                          onChange={(e) =>
                            draftSummary &&
                            setDraftSummary({ ...draftSummary, title: e.target.value })
                          }
                          aria-label="摘要標題"
                          className="w-full font-editorial text-xl sm:text-2xl font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] bg-[#FAF9F5] dark:bg-[#171816] border border-[#2F5E4E] rounded-md px-3 py-1.5 focus:outline-none"
                        />
                      ) : (
                        <h3 className="font-editorial text-xl sm:text-2xl font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                          {renderedSummary.title}
                        </h3>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {!isEditingSummary ? (
                        <button
                          type="button"
                          onClick={startEditingSummary}
                          className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-[#EFECE5] dark:bg-[#2A2C29] hover:bg-[#E5E0D5] dark:hover:bg-[#353733] text-[#1E1F1C] dark:text-[#ECEAE4] cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>編輯此版本</span>
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={cancelEditingSummary}
                            className="px-3 py-1.5 text-xs rounded-md bg-white dark:bg-[#171816] border border-[#1E1F1C]/15 dark:border-white/15 text-[#5D5B55] dark:text-[#A8A49B] cursor-pointer"
                          >
                            取消
                          </button>
                          <button
                            type="button"
                            onClick={saveEditedSummary}
                            className="flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-md bg-[#2F5E4E] hover:bg-[#264D40] text-white cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>儲存修訂</span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Included Sources List */}
                  <div className="pt-3 border-t border-[#1E1F1C]/8 dark:border-white/10">
                    <div className="text-[11px] font-medium text-[#6E6C66] dark:text-[#9D9A93] mb-2">
                      本次依據的來源（點擊可檢視當時擷取的原文內容）：
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {renderedSummary.sourceSnapshots.map((snap) => (
                        <button
                          key={snap.sourceId}
                          type="button"
                          onClick={() =>
                            setInspectedCitation({ snapshot: snap, quote: '' })
                          }
                          className="text-[11px] px-2.5 py-1 rounded-md bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/10 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4] hover:border-[#2F5E4E] transition-colors cursor-pointer truncate max-w-[240px]"
                        >
                          {snap.title}
                        </button>
                      ))}
                    </div>
                  </div>
                </section>

                {/* Structured Summary Sections */}
                <div className="space-y-4">
                  {SUMMARY_SECTION_META.map((meta) => {
                    const statements = renderedSummary.sections[meta.key] ?? [];
                    return (
                      <section
                        key={meta.key}
                        className="rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-5 space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <h4 className="text-sm font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                              {meta.title}
                            </h4>
                            <p className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93]">
                              {meta.description}
                            </p>
                          </div>

                          {isEditingSummary && (
                            <button
                              type="button"
                              onClick={() => addDraftStatement(meta.key)}
                              className="flex items-center gap-1 text-xs text-[#2F5E4E] dark:text-[#78C4A8] hover:underline cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>新增條目</span>
                            </button>
                          )}
                        </div>

                        {statements.length === 0 ? (
                          <p className="text-xs text-[#8A8780] italic">
                            目前來源中沒有足以支持此項目的內容，或尚未確定。
                          </p>
                        ) : (
                          <div className="space-y-2.5">
                            {statements.map((stmt) => {
                              const epStyle =
                                EPISTEMIC_LABELS[stmt.epistemicType];
                              return (
                                <div
                                  key={stmt.id}
                                  className={`rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border ${epStyle.borderClass} p-3.5 space-y-2`}
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    {isEditingSummary ? (
                                      <select
                                        value={stmt.epistemicType}
                                        onChange={(e) =>
                                          updateDraftStatement(meta.key, stmt.id, {
                                            epistemicType: e.target
                                              .value as SummaryEpistemicType,
                                          })
                                        }
                                        aria-label="標記類型"
                                        className="text-[11px] font-medium bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 rounded px-2 py-0.5 text-[#1E1F1C] dark:text-[#ECEAE4]"
                                      >
                                        <option value="fact">來源事實依據</option>
                                        <option value="ai_interpretation">
                                          AI 推論與解讀
                                        </option>
                                        <option value="unknown">
                                          資料不足／尚未確定
                                        </option>
                                      </select>
                                    ) : (
                                      <span
                                        className={`text-[11px] font-medium ${epStyle.textClass}`}
                                      >
                                        {epStyle.label}
                                      </span>
                                    )}

                                    {isEditingSummary && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          removeDraftStatement(meta.key, stmt.id)
                                        }
                                        aria-label="移除此條目"
                                        className="p-1 text-[#8A8780] hover:text-red-700 dark:hover:text-red-400 cursor-pointer"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                  </div>

                                  {isEditingSummary ? (
                                    <textarea
                                      rows={2}
                                      value={stmt.text}
                                      onChange={(e) =>
                                        updateDraftStatement(meta.key, stmt.id, {
                                          text: e.target.value,
                                        })
                                      }
                                      placeholder="輸入摘要條目內容⋯"
                                      className="w-full text-[13px] leading-relaxed text-[#1E1F1C] dark:text-[#ECEAE4] bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 rounded p-2 focus:outline-none focus:border-[#2F5E4E]"
                                    />
                                  ) : (
                                    <p className="text-[13.5px] leading-relaxed text-[#2D2E2A] dark:text-[#ECEAE4] whitespace-pre-wrap">
                                      {stmt.text}
                                    </p>
                                  )}

                                  {/* Clickable Source Citations */}
                                  {stmt.citations.length > 0 && (
                                    <div className="flex flex-wrap items-center gap-2 pt-1">
                                      <span className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93]">
                                        參考來源：
                                      </span>
                                      {stmt.citations.map((cit, cIdx) => {
                                        const snap =
                                          renderedSummary.sourceSnapshots.find(
                                            (s) => s.sourceId === cit.sourceId
                                          );
                                        if (!snap) return null;
                                        return (
                                          <button
                                            key={`${cit.sourceId}_${cIdx}`}
                                            type="button"
                                            onClick={() =>
                                              openCitationInspector(
                                                renderedSummary.sourceSnapshots,
                                                cit.sourceId,
                                                cit.quote
                                              )
                                            }
                                            className="text-[11px] font-medium text-[#2F5E4E] dark:text-[#78C4A8] hover:underline bg-white dark:bg-[#232421] border border-[#2F5E4E]/20 dark:border-[#78C4A8]/20 px-2 py-0.5 rounded cursor-pointer truncate max-w-[260px]"
                                          >
                                            [{cIdx + 1}] {snap.title}
                                          </button>
                                        );
                                      })}
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </section>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Source Citation Inspection Drawer / Modal */}
      {inspectedCitation && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-[1px]"
          onClick={() => setInspectedCitation(null)}
        >
          <div
            className="w-full max-w-lg h-full bg-[#FAF9F5] dark:bg-[#1C1D1B] border-l border-[#1E1F1C]/12 dark:border-white/12 shadow-xl flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-[#1E1F1C]/10 dark:border-white/10 flex items-start justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <div className="text-[11px] text-[#2F5E4E] dark:text-[#78C4A8] font-medium">
                  來源原文檢視
                </div>
                <h4 className="text-base font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] truncate mt-0.5">
                  {inspectedCitation.snapshot.title}
                </h4>
                {inspectedCitation.snapshot.subtitle && (
                  <div className="text-xs text-[#6E6C66] dark:text-[#9D9A93] mt-0.5">
                    {inspectedCitation.snapshot.subtitle}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => setInspectedCitation(null)}
                aria-label="關閉來源檢視"
                className="p-1.5 text-[#5D5B55] dark:text-[#A8A49B] hover:text-[#1E1F1C] dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-4">
              {inspectedCitation.quote && (
                <div className="rounded-lg bg-[#EBF2EF] dark:bg-[#22352E] border border-[#2F5E4E]/25 p-3.5 space-y-1">
                  <div className="text-[11px] font-medium text-[#2F5E4E] dark:text-[#88C7B0]">
                    AI 引述的相關片段
                  </div>
                  <p className="text-xs leading-relaxed text-[#1E1F1C] dark:text-[#ECEAE4] whitespace-pre-wrap">
                    「{inspectedCitation.quote}」
                  </p>
                </div>
              )}

              <div className="space-y-1.5">
                <div className="text-[11px] font-medium text-[#6E6C66] dark:text-[#9D9A93]">
                  完整來源內容快照（唯讀，未改動原始檔案）
                </div>
                <div className="rounded-lg bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-4 text-[13px] leading-relaxed text-[#2D2E2A] dark:text-[#ECEAE4] whitespace-pre-wrap">
                  {inspectedCitation.snapshot.excerptText}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
