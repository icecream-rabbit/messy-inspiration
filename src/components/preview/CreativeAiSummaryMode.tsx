import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  LayoutGrid,
  Lock,
  MessageSquare,
  Plus,
  RefreshCw,
  Settings,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext';
import {
  AiConnectionProfile,
  AiFeatureRouting,
  AiSummaryRecord,
  ArchiveRecord,
  CanvasItem,
  ChatThread,
  CreativeCanvasDoc,
  MessageAnnotation,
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
  getSummarySectionMeta,
} from '../../services/aiSummaryService';
import { isAiModeRuntimeAllowed } from '../../services/workspaceMode';
import { formatFullDateTime, formatRelativeOrDate } from '../../utils/formatters';
import { AutoWrapBodyField } from './AutoWrapBodyField';

interface CreativeAiSummaryModeProps {
  canvasItems: CanvasItem[];
  creativeCanvases?: CreativeCanvasDoc[];
  chatThreads: ChatThread[];
  archiveRecords: ArchiveRecord[];
  messageAnnotations?: MessageAnnotation[];
  aiConnections: AiConnectionProfile[];
  aiFeatureRouting: AiFeatureRouting[];
  aiSummaries: AiSummaryRecord[];
  onSaveSummary: (summary: AiSummaryRecord) => void;
  onDeleteSummary: (id: string) => void;
  onNavigateToSettings: () => void;
}

const SOURCE_GROUP_ICONS: Array<{
  kind: SummarySourceKind;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { kind: 'canvas_note', icon: FileText },
  { kind: 'canvas_document', icon: Layers },
  { kind: 'canvas_image', icon: ImageIcon },
  { kind: 'creative_canvas', icon: LayoutGrid },
  { kind: 'buddy_chat', icon: MessageSquare },
  { kind: 'external_archive', icon: BookOpen },
];

const EPISTEMIC_STYLES: Record<
  SummaryEpistemicType,
  { textClass: string; borderClass: string }
> = {
  fact: {
    textClass: 'text-[#2F5E4E] dark:text-[#78C4A8]',
    borderClass: 'border-[#2F5E4E]/25 dark:border-[#78C4A8]/25',
  },
  ai_interpretation: {
    textClass: 'text-[#8C6D3F] dark:text-[#D9B675]',
    borderClass: 'border-[#8C6D3F]/25 dark:border-[#D9B675]/25',
  },
  unknown: {
    textClass: 'text-[#6E6C66] dark:text-[#9D9A93]',
    borderClass: 'border-[#1E1F1C]/15 dark:border-white/15',
  },
};

const AutoWrapSummaryTitleInput: React.FC<{
  value: string;
  onChange: (next: string) => void;
  ariaLabel: string;
}> = ({ value, onChange, ariaLabel }) => {
  const ref = useRef<HTMLTextAreaElement>(null);

  const syncHeight = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    const cs = window.getComputedStyle(el);
    const borderY =
      (parseFloat(cs.borderTopWidth) || 0) + (parseFloat(cs.borderBottomWidth) || 0);
    el.style.height = `${Math.ceil(el.scrollHeight + borderY)}px`;
  }, []);

  useEffect(() => {
    syncHeight();
  }, [value, syncHeight]);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => syncHeight());
    observer.observe(el);
    return () => observer.disconnect();
  }, [syncHeight]);

  return (
    <textarea
      ref={ref}
      rows={1}
      value={value}
      onChange={(e) => {
        onChange(e.target.value.replace(/\r?\n/g, ' '));
        syncHeight();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          e.currentTarget.blur();
        }
      }}
      aria-label={ariaLabel}
      className="w-full min-w-0 block resize-none overflow-hidden break-words wrap-anywhere [writing-mode:horizontal-tb] leading-snug font-editorial text-lg sm:text-xl md:text-2xl font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] bg-[#FAF9F5] dark:bg-[#171816] border border-[#2F5E4E] rounded-md px-3 py-1.5 focus:outline-none"
    />
  );
};

export const CreativeAiSummaryMode: React.FC<CreativeAiSummaryModeProps> = ({
  canvasItems,
  creativeCanvases = [],
  chatThreads,
  archiveRecords,
  messageAnnotations = [],
  aiConnections,
  aiFeatureRouting,
  aiSummaries,
  onSaveSummary,
  onDeleteSummary,
  onNavigateToSettings,
}) => {
  const { language, t } = useI18n();
  const m2 = t.preview.mode2;

  const sectionMeta = useMemo(
    () => getSummarySectionMeta(language),
    [language]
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

  const selectableSources = useMemo(
    () =>
      collectSelectableSummarySources(
        canvasItems,
        chatThreads,
        archiveRecords,
        language,
        {
          creativeCanvases,
          messageAnnotations,
          buddyId: activeConnection?.id,
        }
      ),
    [
      canvasItems,
      creativeCanvases,
      chatThreads,
      archiveRecords,
      messageAnnotations,
      activeConnection?.id,
      language,
    ]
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
    creative_canvas: true,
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

  const summaryAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      summaryAbortRef.current?.abort();
      summaryAbortRef.current = null;
    };
  }, []);

  const handleGenerateSummary = async (asRegeneration: boolean) => {
    if (!activeConnection || !isAiModeRuntimeAllowed()) return;
    summaryAbortRef.current?.abort();
    const controller = new AbortController();
    summaryAbortRef.current = controller;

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
        language,
        signal: controller.signal,
      });

      if (controller.signal.aborted || !isAiModeRuntimeAllowed()) {
        return;
      }

      onSaveSummary(newSummary);
      setActiveSummaryId(newSummary.id);
      setIsEditingSummary(false);
      setDraftSummary(null);
      setMobileViewTab('summary');

      if (hadEditedCurrent) {
        setVersionNotice(
          m2.noticeRegeneratedEdited(
            editedTitleSnapshot ?? '',
            newSummary.versionNumber
          )
        );
      } else {
        setVersionNotice(
          m2.noticeGenerated(
            newSummary.sourceSnapshots.length,
            newSummary.title,
            newSummary.versionNumber
          )
        );
      }
      window.setTimeout(() => setVersionNotice(null), 6000);
    } catch (err) {
      if (
        controller.signal.aborted ||
        (err instanceof Error &&
          (err.name === 'AbortError' || err.name === 'AiModeBlockedError'))
      ) {
        return;
      }
      setGenerationError(
        err instanceof Error ? err.message : t.services.summaryUnknownError
      );
    } finally {
      if (summaryAbortRef.current === controller) {
        summaryAbortRef.current = null;
      }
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
      title:
        draftSummary.title.trim() ||
        t.services.summaryDefaultTitle(draftSummary.versionNumber),
      isUserEdited: true,
      userEditedAt: now,
      updatedAt: now,
    };
    onSaveSummary(updated);
    setIsEditingSummary(false);
    setDraftSummary(null);
    setVersionNotice(m2.noticeSavedRevision);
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
            {m2.selectSourcesHeading(selectedSources.length)}
          </span>
          <div className="flex items-center gap-2 text-[11px]">
            <button
              type="button"
              onClick={handleSelectAllAuthorised}
              className="text-[#2F5E4E] dark:text-[#78C4A8] hover:underline cursor-pointer"
            >
              {m2.selectAllAvailable}
            </button>
            <span className="text-[#1E1F1C]/20 dark:text-white/20">|</span>
            <button
              type="button"
              onClick={handleClearSources}
              className="text-[#6E6C66] dark:text-[#9D9A93] hover:underline cursor-pointer"
            >
              {m2.clearSources}
            </button>
          </div>
        </div>

        <p className="text-[11px] leading-relaxed text-[#6E6C66] dark:text-[#9D9A93]">
          {m2.sourcesPrivacyHint}
        </p>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-3">
        {SOURCE_GROUP_ICONS.map((group) => {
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
                  <span className="text-xs font-medium text-[#1E1F1C] dark:text-[#ECEAE4] break-words lg:truncate">
                    {m2.sourceGroups[group.kind]}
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
                      {m2.noSourcesInGroup}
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
                              aria-label={t.archive.detail.msgUnauthorised}
                            />
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="font-medium text-[#1E1F1C] dark:text-[#ECEAE4] wrap-anywhere">
                              {src.title}
                            </div>
                            <div className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93] wrap-anywhere">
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
              <span>{m2.generatingBtn}</span>
            </>
          ) : activeSummary ? (
            <>
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{m2.regenerateBtn(selectedSources.length)}</span>
            </>
          ) : (
            <>
              <Sparkles className="w-3.5 h-3.5" />
              <span>{m2.generateBtn(selectedSources.length)}</span>
            </>
          )}
        </button>
        {activeSummary?.isUserEdited && (
          <p className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93] leading-snug">
            {m2.editedVersionRegenHint}
          </p>
        )}
      </div>
    </div>
  );

  const renderVersionsPanel = () => (
    <div className="flex flex-col h-full min-h-0">
      <div className="p-3.5 border-b border-[#1E1F1C]/8 dark:border-white/10 shrink-0">
        <div className="text-xs font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
          {m2.versionsHeading(aiSummaries.length)}
        </div>
        <p className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93] mt-0.5">
          {m2.versionsDesc}
        </p>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-[#1E1F1C]/6 dark:divide-white/8">
        {aiSummaries.length === 0 ? (
          <div className="p-6 text-center text-xs text-[#6E6C66] dark:text-[#9D9A93]">
            {m2.noVersionsYet}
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
                    <div className="flex items-start gap-1.5 min-w-0">
                      <span className="text-[11px] font-medium text-[#2F5E4E] dark:text-[#78C4A8] font-tabular shrink-0 pt-0.5">
                        v{ver.versionNumber}
                      </span>
                      <span className="text-xs font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] wrap-anywhere">
                        {ver.title}
                      </span>
                    </div>
                    <div className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93] mt-1 font-tabular wrap-anywhere">
                      {m2.versionSourcesAndModel(
                        ver.sourceSnapshots.length,
                        ver.modelLabel
                      )}
                    </div>
                    <div className="text-[11px] text-[#8A8780] mt-0.5 font-tabular wrap-anywhere">
                      {formatFullDateTime(ver.updatedAt, language)}
                      {ver.isUserEdited ? m2.versionEditedTag : ''}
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
                          {t.chat.delete}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2 py-0.5 rounded bg-white dark:bg-[#232421] border border-[#1E1F1C]/15 dark:border-white/15 cursor-pointer"
                        >
                          {t.chat.cancel}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(ver.id)}
                        aria-label={m2.deleteVersionAria}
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
                    {m2.loadVersionSources}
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
    <div className="flex-1 min-h-0 flex flex-col min-w-0 max-w-full bg-[#F6F5F0] dark:bg-[#161715] @container [writing-mode:horizontal-tb]">
      {/* AI Connection Status & Picker Bar */}
      <div className="px-4 sm:px-6 py-3 bg-[#FAF9F5] dark:bg-[#1C1D1B] border-b border-[#1E1F1C]/10 dark:border-white/10 shrink-0">
        {configuredConnections.length === 0 ? (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg bg-[#EFECE5] dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 px-4 py-3">
            <div className="flex items-start gap-2.5 min-w-0 flex-1">
              <Cpu className="w-4 h-4 text-[#8C6D3F] dark:text-[#D9B675] mt-0.5 shrink-0" />
              <div className="text-xs leading-relaxed text-[#46443F] dark:text-[#C2BEB5] min-w-0 break-words">
                <span className="font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                  {m2.needConnectionTitle}{' '}
                </span>
                {m2.needConnectionDesc}
              </div>
            </div>
            <button
              type="button"
              onClick={onNavigateToSettings}
              className="flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 text-xs font-medium rounded-md bg-[#2F5E4E] hover:bg-[#264D40] text-white cursor-pointer shrink-0"
            >
              <Settings className="w-3.5 h-3.5" />
              <span>{m2.goToSettingsBtn}</span>
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-xs min-w-0 max-w-full">
              <Cpu className="w-3.5 h-3.5 text-[#2F5E4E] dark:text-[#78C4A8] shrink-0" />
              <span className="text-[#5D5B55] dark:text-[#A8A49B]">
                {m2.usingConnectionLabel}
              </span>
              <select
                value={selectedConnectionId}
                onChange={(e) => setSelectedConnectionId(e.target.value)}
                aria-label={m2.connectionSelectAria}
                className="px-2.5 py-1.5 text-xs rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/15 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4] max-w-full min-w-0"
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
              {m2.manageConnectionsBtn}
            </button>
          </div>
        )}
      </div>

      {/* Compact Switcher whenever Mode 2 container is narrower than @3xl (768px) */}
      <div className="@3xl:hidden px-4 py-2 bg-[#FAF9F5] dark:bg-[#1C1D1B] border-b border-[#1E1F1C]/10 dark:border-white/10 flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={() => setMobileViewTab('sources')}
          className={`flex-1 py-1.5 px-2 text-xs font-medium rounded-md transition-colors cursor-pointer truncate ${
            mobileViewTab === 'sources'
              ? 'bg-[#2F5E4E] text-white'
              : 'bg-[#EFECE5] dark:bg-[#232421] text-[#4F4D47] dark:text-[#C2BEB5]'
          }`}
        >
          {m2.mobileSourcesTab(selectedSources.length)}
        </button>
        <button
          type="button"
          onClick={() => setMobileViewTab('summary')}
          className={`flex-1 py-1.5 px-2 text-xs font-medium rounded-md transition-colors cursor-pointer truncate ${
            mobileViewTab === 'summary'
              ? 'bg-[#2F5E4E] text-white'
              : 'bg-[#EFECE5] dark:bg-[#232421] text-[#4F4D47] dark:text-[#C2BEB5]'
          }`}
        >
          {m2.mobileSummaryTab}
        </button>
        <button
          type="button"
          onClick={() => setMobileViewTab('versions')}
          className={`flex-1 py-1.5 px-2 text-xs font-medium rounded-md transition-colors cursor-pointer truncate ${
            mobileViewTab === 'versions'
              ? 'bg-[#2F5E4E] text-white'
              : 'bg-[#EFECE5] dark:bg-[#232421] text-[#4F4D47] dark:text-[#C2BEB5]'
          }`}
        >
          {m2.mobileVersionsTab(aiSummaries.length)}
        </button>
      </div>

      {/* Alerts */}
      {generationError && (
        <div className="px-4 sm:px-6 py-2.5 bg-red-50 dark:bg-red-950/40 border-b border-red-200 dark:border-red-900 text-xs text-red-900 dark:text-red-200 flex items-start justify-between gap-2 shrink-0">
          <div className="flex items-start gap-2 min-w-0 flex-1">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="min-w-0 break-words">{generationError}</span>
          </div>
          <button
            type="button"
            onClick={() => setGenerationError(null)}
            aria-label={m2.closeErrorAria}
            className="cursor-pointer shrink-0 p-0.5"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {versionNotice && (
        <div className="px-4 sm:px-6 py-2.5 bg-[#EBF2EF] dark:bg-[#22352E] border-b border-[#2F5E4E]/20 text-xs text-[#2F5E4E] dark:text-[#88C7B0] flex items-start justify-between gap-2 shrink-0">
          <div className="flex items-start gap-2 min-w-0 flex-1">
            <Check className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="min-w-0 break-words">{versionNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setVersionNotice(null)}
            aria-label={m2.closeNoticeAria}
            className="cursor-pointer shrink-0 p-0.5"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main Split Workspace — sidebar side-by-side only when container >= @3xl (768px) */}
      <div className="flex-1 min-h-0 flex min-w-0">
        {/* Wide Container Left Panel (Sources & Versions) */}
        <aside className="hidden @3xl:flex w-[320px] @5xl:w-[360px] shrink-0 border-r border-[#1E1F1C]/10 dark:border-white/10 bg-[#FAF9F5] dark:bg-[#1C1D1B] flex-col min-h-0">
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
                {m2.sourcesTab(selectedSources.length)}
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
                {m2.versionsTab(aiSummaries.length)}
              </button>
            </div>
          </div>

          <div className="flex-1 min-h-0">
            {leftTab === 'sources' ? renderSourceSelectorPanel() : renderVersionsPanel()}
          </div>
        </aside>

        {/* Compact Views for Sources & Versions (< @3xl) */}
        {mobileViewTab === 'sources' && (
          <div className="@3xl:hidden flex-1 min-h-0 min-w-0 w-full flex flex-col bg-[#FAF9F5] dark:bg-[#1C1D1B]">
            {renderSourceSelectorPanel()}
          </div>
        )}

        {mobileViewTab === 'versions' && (
          <div className="@3xl:hidden flex-1 min-h-0 min-w-0 w-full flex flex-col bg-[#FAF9F5] dark:bg-[#1C1D1B]">
            {renderVersionsPanel()}
          </div>
        )}

        {/* Right / Main Summary Reader & Editor Pane */}
        <div
          className={`${
            mobileViewTab === 'summary' ? 'flex w-full' : 'hidden @3xl:flex'
          } flex-1 min-w-0 flex-col min-h-0`}
        >
          {!renderedSummary ? (
            <div className="flex-1 flex items-center justify-center p-6 min-w-0">
              <div className="w-full max-w-md text-center space-y-3 rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-6">
                <BookOpen className="w-7 h-7 text-[#2F5E4E] dark:text-[#78C4A8] mx-auto" />
                <h3 className="text-base font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] break-words">
                  {m2.emptySummaryTitle}
                </h3>
                <p className="text-xs leading-relaxed text-[#5D5B55] dark:text-[#A8A49B] break-words">
                  {m2.emptySummaryDesc}
                </p>
              </div>
            </div>
          ) : (
            <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 py-5 sm:py-6 min-w-0">
              <div className="max-w-4xl mx-auto space-y-6 min-w-0">
                {/* Summary Header Card */}
                <section className="@container rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-4 sm:p-6 space-y-4 min-w-0">
                  <div className="flex flex-col @md:flex-row @md:items-start @md:justify-between gap-3 min-w-0">
                    <div className="min-w-0 @md:flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-[#6E6C66] dark:text-[#9D9A93] font-tabular mb-1.5">
                        <span className="font-semibold text-[#2F5E4E] dark:text-[#78C4A8]">
                          {m2.versionLabel(renderedSummary.versionNumber)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="break-words">{renderedSummary.modelLabel}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {m2.updatedAtLabel(
                            formatRelativeOrDate(
                              renderedSummary.updatedAt,
                              language
                            )
                          )}
                        </span>
                        {renderedSummary.isUserEdited && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-[#8C6D3F] dark:text-[#D9B675] font-medium">
                              {m2.manuallyEditedTag}
                            </span>
                          </>
                        )}
                      </div>

                      {isEditingSummary ? (
                        <AutoWrapSummaryTitleInput
                          value={renderedSummary.title}
                          onChange={(nextTitle) =>
                            draftSummary &&
                            setDraftSummary({ ...draftSummary, title: nextTitle })
                          }
                          ariaLabel={t.archive.detail.edit}
                        />
                      ) : (
                        <h3 className="font-editorial text-lg sm:text-xl md:text-2xl font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] break-words leading-snug">
                          {renderedSummary.title}
                        </h3>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0 max-w-full">
                      {!isEditingSummary ? (
                        <button
                          type="button"
                          onClick={startEditingSummary}
                          className="flex items-center gap-1.5 px-3 py-2 md:py-1.5 text-xs font-medium rounded-md bg-[#EFECE5] dark:bg-[#2A2C29] hover:bg-[#E5E0D5] dark:hover:bg-[#353733] text-[#1E1F1C] dark:text-[#ECEAE4] cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>{m2.editVersionBtn}</span>
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={cancelEditingSummary}
                            className="px-3 py-2 md:py-1.5 text-xs rounded-md bg-white dark:bg-[#171816] border border-[#1E1F1C]/15 dark:border-white/15 text-[#5D5B55] dark:text-[#A8A49B] cursor-pointer"
                          >
                            {t.chat.cancel}
                          </button>
                          <button
                            type="button"
                            onClick={saveEditedSummary}
                            className="flex items-center gap-1 px-3 py-2 md:py-1.5 text-xs font-medium rounded-md bg-[#2F5E4E] hover:bg-[#264D40] text-white cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>{m2.saveRevisionBtn}</span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Included Sources List */}
                  <div className="pt-3 border-t border-[#1E1F1C]/8 dark:border-white/10">
                    <div className="text-[11px] font-medium text-[#6E6C66] dark:text-[#9D9A93] mb-2">
                      {m2.includedSourcesLabel}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {renderedSummary.sourceSnapshots.map((snap) => (
                        <button
                          key={snap.sourceId}
                          type="button"
                          onClick={() =>
                            setInspectedCitation({ snapshot: snap, quote: '' })
                          }
                          className="text-[11px] px-2.5 py-1 rounded-md bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/10 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4] hover:border-[#2F5E4E] transition-colors cursor-pointer max-w-full min-w-0 text-left whitespace-normal break-words"
                        >
                          {snap.title}
                        </button>
                      ))}
                    </div>
                  </div>
                </section>

                {/* Structured Summary Sections */}
                <div className="space-y-4 min-w-0">
                  {sectionMeta.map((meta) => {
                    const statements = renderedSummary.sections[meta.key] ?? [];
                    return (
                      <section
                        key={meta.key}
                        className="@container rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-4 sm:p-5 space-y-3 min-w-0"
                      >
                        <div className="flex flex-col @sm:flex-row @sm:items-center @sm:justify-between gap-2 min-w-0">
                          <div className="min-w-0 @sm:flex-1">
                            <h4 className="text-sm font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] break-words">
                              {meta.title}
                            </h4>
                            <p className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93] break-words">
                              {meta.description}
                            </p>
                          </div>

                          {isEditingSummary && (
                            <button
                              type="button"
                              onClick={() => addDraftStatement(meta.key)}
                              className="flex items-center gap-1 text-xs text-[#2F5E4E] dark:text-[#78C4A8] hover:underline cursor-pointer shrink-0 self-start @sm:self-auto"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>{m2.addStatementBtn}</span>
                            </button>
                          )}
                        </div>

                        {statements.length === 0 ? (
                          <p className="text-xs text-[#8A8780] italic break-words">
                            {m2.noSupportingContent}
                          </p>
                        ) : (
                          <div className="space-y-2.5 min-w-0">
                            {statements.map((stmt) => {
                              const epStyle =
                                EPISTEMIC_STYLES[stmt.epistemicType];
                              return (
                                <div
                                  key={stmt.id}
                                  className={`rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border ${epStyle.borderClass} p-3.5 space-y-2 min-w-0`}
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
                                        aria-label={m2.epistemicAria}
                                        className="text-[11px] font-medium bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 rounded px-2 py-0.5 text-[#1E1F1C] dark:text-[#ECEAE4]"
                                      >
                                        <option value="fact">
                                          {m2.epistemicLabels.fact}
                                        </option>
                                        <option value="ai_interpretation">
                                          {m2.epistemicLabels.ai_interpretation}
                                        </option>
                                        <option value="unknown">
                                          {m2.epistemicLabels.unknown}
                                        </option>
                                      </select>
                                    ) : (
                                      <span
                                        className={`text-[11px] font-medium ${epStyle.textClass}`}
                                      >
                                        {m2.epistemicLabels[stmt.epistemicType]}
                                      </span>
                                    )}

                                    {isEditingSummary && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          removeDraftStatement(meta.key, stmt.id)
                                        }
                                        aria-label={m2.removeStatementAria}
                                        className="p-1 text-[#8A8780] hover:text-red-700 dark:hover:text-red-400 cursor-pointer"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                  </div>

                                  {isEditingSummary ? (
                                    <AutoWrapBodyField
                                      minRows={2}
                                      value={stmt.text}
                                      onChange={(nextText) =>
                                        updateDraftStatement(meta.key, stmt.id, {
                                          text: nextText,
                                        })
                                      }
                                      placeholder={m2.statementPlaceholder}
                                      className="block w-full min-w-0 text-[13px] leading-relaxed text-[#1E1F1C] dark:text-[#ECEAE4] bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 rounded p-2 focus:outline-none focus:border-[#2F5E4E]"
                                    />
                                  ) : (
                                    <p className="text-[13.5px] leading-relaxed text-[#2D2E2A] dark:text-[#ECEAE4] whitespace-pre-wrap wrap-anywhere">
                                      {stmt.text}
                                    </p>
                                  )}

                                  {/* Clickable Source Citations */}
                                  {stmt.citations.length > 0 && (
                                    <div className="flex flex-wrap items-center gap-2 pt-1 min-w-0">
                                      <span className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93]">
                                        {m2.citationsLabel}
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
                                            className="text-[11px] font-medium text-[#2F5E4E] dark:text-[#78C4A8] hover:underline bg-white dark:bg-[#232421] border border-[#2F5E4E]/20 dark:border-[#78C4A8]/20 px-2 py-1 rounded cursor-pointer max-w-full min-w-0 text-left whitespace-normal wrap-anywhere"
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
            className="w-full max-w-full sm:max-w-lg h-full bg-[#FAF9F5] dark:bg-[#1C1D1B] border-l border-[#1E1F1C]/12 dark:border-white/12 shadow-xl flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 sm:px-5 py-4 border-b border-[#1E1F1C]/10 dark:border-white/10 flex items-start justify-between gap-3 shrink-0">
              <div className="min-w-0 flex-1">
                <div className="text-[11px] text-[#2F5E4E] dark:text-[#78C4A8] font-medium">
                  {m2.drawerTitle}
                </div>
                <h4 className="text-base font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] wrap-anywhere mt-0.5">
                  {inspectedCitation.snapshot.title}
                </h4>
                {inspectedCitation.snapshot.subtitle && (
                  <div className="text-xs text-[#6E6C66] dark:text-[#9D9A93] mt-0.5 wrap-anywhere">
                    {inspectedCitation.snapshot.subtitle}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => setInspectedCitation(null)}
                aria-label={m2.closeDrawerAria}
                className="p-2 text-[#5D5B55] dark:text-[#A8A49B] hover:text-[#1E1F1C] dark:hover:text-white cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-4">
              {inspectedCitation.quote && (
                <div className="rounded-lg bg-[#EBF2EF] dark:bg-[#22352E] border border-[#2F5E4E]/25 p-3.5 space-y-1">
                  <div className="text-[11px] font-medium text-[#2F5E4E] dark:text-[#88C7B0]">
                    {m2.quotedExcerptLabel}
                  </div>
                  <p className="text-xs leading-relaxed text-[#1E1F1C] dark:text-[#ECEAE4] whitespace-pre-wrap wrap-anywhere">
                    {t.services.quoteText(inspectedCitation.quote)}
                  </p>
                </div>
              )}

              <div className="space-y-1.5">
                <div className="text-[11px] font-medium text-[#6E6C66] dark:text-[#9D9A93]">
                  {m2.snapshotContentLabel}
                </div>
                <div className="rounded-lg bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-4 text-[13px] leading-relaxed text-[#2D2E2A] dark:text-[#ECEAE4] whitespace-pre-wrap wrap-anywhere">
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
