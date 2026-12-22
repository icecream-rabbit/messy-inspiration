import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext';
import {
  ArchiveRecord,
  CanvasItem,
  ChatThread,
  CreativeCanvasDoc,
  CreativeJournalEntry,
  CreativePreviewData,
  CreativeVersionSnapshot,
  ExportCategory,
  MessySpaceDoc,
  PersonalTemplateDoc,
  ResearchRecord,
  SourceReferenceRecord,
  WorkspaceMode,
} from '../../types/models';
import {
  ClearDataReport,
  ClearFeatureTarget,
  clearAllUserDataExplicit,
  clearFeatureDataExplicit,
} from '../../services/db';
import { exportWorkspaceData } from '../../services/dataPortability';

const FULL_CLEAR_CONFIRM_PHRASE = 'CLEAR ALL DATA';

const MULTI_ITEM_FEATURES: ReadonlySet<ClearFeatureTarget> = new Set([
  'messy_space',
  'creative_canvas',
  'creative_preview',
  'personal_templates',
]);

interface ClearDataModalProps {
  open: boolean;
  workspaceMode: WorkspaceMode;
  messySpaces: MessySpaceDoc[];
  canvasItems: CanvasItem[];
  creativeCanvases: CreativeCanvasDoc[];
  creativePreviews: CreativePreviewData[];
  aiSummariesCount?: number;
  personalTemplates: PersonalTemplateDoc[];
  chatThreads: ChatThread[];
  archiveRecords: ArchiveRecord[];
  creativeVersions: CreativeVersionSnapshot[];
  sourceReferences: SourceReferenceRecord[];
  researchRecords?: ResearchRecord[];
  journalEntries: CreativeJournalEntry[];
  onClose: () => void;
  onCleared: (report: ClearDataReport) => Promise<void> | void;
}

export const ClearDataModal: React.FC<ClearDataModalProps> = ({
  open,
  workspaceMode,
  messySpaces,
  canvasItems,
  creativeCanvases,
  creativePreviews,
  aiSummariesCount = 0,
  personalTemplates,
  chatThreads,
  archiveRecords,
  creativeVersions,
  sourceReferences,
  researchRecords = [],
  journalEntries,
  onClose,
  onCleared,
}) => {
  const { language, t } = useI18n();
  const cd = t.settings.data.clearData;
  const headingId = useId();

  const [mode, setMode] = useState<'feature' | 'all'>('feature');
  const [step, setStep] = useState<'select' | 'confirm'>('select');
  const [feature, setFeature] = useState<ClearFeatureTarget>('messy_space');
  const [featureScope, setFeatureScope] = useState<'all' | 'specific'>('all');
  const [selectedItemId, setSelectedItemId] = useState<string>('');
  const [confirmPhrase, setConfirmPhrase] = useState('');
  const [busy, setBusy] = useState(false);
  const [backupBusy, setBackupBusy] = useState(false);
  const [backupSaved, setBackupSaved] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [viewportStyle, setViewportStyle] = useState<React.CSSProperties>({});
  const bodyRef = useRef<HTMLDivElement>(null);

  // Reset modal transient state each time it opens
  useEffect(() => {
    if (!open) return;
    setMode('feature');
    setStep('select');
    setFeature('messy_space');
    setFeatureScope('all');
    setSelectedItemId(messySpaces[0]?.id ?? '');
    setConfirmPhrase('');
    setBusy(false);
    setBackupBusy(false);
    setBackupSaved(false);
    setErrorMsg(null);
  }, [open, messySpaces]);

  // Reset scroll position when switching between select and confirm steps
  useEffect(() => {
    if (!open || !bodyRef.current) return;
    bodyRef.current.scrollTop = 0;
  }, [open, step]);

  // Sync dialog overlay to live visualViewport so Samsung Internet address bar,
  // bottom toolbar, and soft keyboard never clip the footer action buttons.
  useEffect(() => {
    if (!open) {
      setViewportStyle({});
      return;
    }
    const updateViewport = () => {
      const vv = window.visualViewport;
      if (!vv) {
        setViewportStyle({});
        return;
      }
      setViewportStyle({
        height: `${Math.round(vv.height)}px`,
        top: `${Math.round(vv.offsetTop)}px`,
      });
    };
    updateViewport();
    const vv = window.visualViewport;
    if (vv) {
      vv.addEventListener('resize', updateViewport);
      vv.addEventListener('scroll', updateViewport);
    }
    window.addEventListener('orientationchange', updateViewport);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      if (vv) {
        vv.removeEventListener('resize', updateViewport);
        vv.removeEventListener('scroll', updateViewport);
      }
      window.removeEventListener('orientationchange', updateViewport);
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);

  // Esc key closes dialog cleanly when idle
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, busy, onClose]);

  const featureOptions = useMemo(() => {
    const base: { id: ClearFeatureTarget; count: number }[] = [
      {
        id: 'messy_space',
        count: messySpaces.length + canvasItems.length,
      },
      {
        id: 'creative_canvas',
        count: creativeCanvases.length,
      },
      {
        id: 'creative_preview',
        count: creativePreviews.length + aiSummariesCount,
      },
      {
        id: 'personal_templates',
        count: personalTemplates.length,
      },
    ];

    if (workspaceMode === 'anti_ai' || creativeVersions.length > 0) {
      base.push({ id: 'versions', count: creativeVersions.length });
    }
    if (workspaceMode === 'anti_ai' || sourceReferences.length > 0) {
      base.push({ id: 'references', count: sourceReferences.length });
    }
    if (workspaceMode === 'anti_ai' || journalEntries.length > 0) {
      base.push({ id: 'journal', count: journalEntries.length });
    }
    if (workspaceMode === 'ai' || chatThreads.length > 0) {
      base.push({ id: 'chat', count: chatThreads.length });
    }
    if (workspaceMode === 'ai' || archiveRecords.length > 0) {
      base.push({ id: 'archive', count: archiveRecords.length });
    }
    if (workspaceMode === 'ai' || researchRecords.length > 0) {
      base.push({ id: 'research_library', count: researchRecords.length });
    }

    return base;
  }, [
    workspaceMode,
    messySpaces.length,
    canvasItems.length,
    creativeCanvases.length,
    creativePreviews.length,
    personalTemplates.length,
    creativeVersions.length,
    sourceReferences.length,
    researchRecords.length,
    journalEntries.length,
    chatThreads.length,
    archiveRecords.length,
  ]);

  const selectableItems = useMemo(() => {
    const fallbackSpaceId =
      [...messySpaces].sort((a, b) => a.createdAt - b.createdAt)[0]?.id ?? '';

    switch (feature) {
      case 'messy_space':
        return messySpaces.map((sp) => {
          const itemCount = canvasItems.filter(
            (it) => (it.spaceId ?? fallbackSpaceId) === sp.id
          ).length;
          return {
            id: sp.id,
            label: `${sp.title} (${itemCount})`,
            rawTitle: sp.title,
            childCount: itemCount,
          };
        });
      case 'creative_canvas':
        return creativeCanvases.map((cv) => ({
          id: cv.id,
          label: cv.title,
          rawTitle: cv.title,
          childCount: 1,
        }));
      case 'creative_preview':
        return creativePreviews.map((pv) => ({
          id: pv.id,
          label: pv.conceptTitle || pv.id,
          rawTitle: pv.conceptTitle || pv.id,
          childCount: 1,
        }));
      case 'personal_templates':
        return personalTemplates.map((tp) => ({
          id: tp.id,
          label: tp.title,
          rawTitle: tp.title,
          childCount: 1,
        }));
      default:
        return [];
    }
  }, [
    feature,
    messySpaces,
    canvasItems,
    creativeCanvases,
    creativePreviews,
    personalTemplates,
  ]);

  // Keep selectedItemId aligned with currently chosen feature
  useEffect(() => {
    if (!MULTI_ITEM_FEATURES.has(feature)) {
      setFeatureScope('all');
      setSelectedItemId('');
      return;
    }
    if (selectableItems.length === 0) {
      setFeatureScope('all');
      setSelectedItemId('');
      return;
    }
    if (!selectableItems.some((item) => item.id === selectedItemId)) {
      setSelectedItemId(selectableItems[0].id);
    }
  }, [feature, selectableItems, selectedItemId]);

  const totalUserRecords =
    messySpaces.length +
    canvasItems.length +
    creativeCanvases.length +
    creativePreviews.length +
    aiSummariesCount +
    personalTemplates.length +
    chatThreads.length +
    archiveRecords.length +
    creativeVersions.length +
    sourceReferences.length +
    researchRecords.length +
    journalEntries.length;

  const selectedSingleItem = selectableItems.find((i) => i.id === selectedItemId);
  const supportsSpecificItem = MULTI_ITEM_FEATURES.has(feature);
  const isSpecificItem =
    supportsSpecificItem && featureScope === 'specific' && Boolean(selectedSingleItem);

  const deletionSummaryText = useMemo(() => {
    if (mode === 'all') {
      return cd.summaryAllModeB(totalUserRecords);
    }
    switch (feature) {
      case 'messy_space':
        if (isSpecificItem && selectedSingleItem) {
          return cd.summarySingleSpaceAndItems(
            selectedSingleItem.rawTitle,
            selectedSingleItem.childCount
          );
        }
        return cd.summarySpacesAndItems(messySpaces.length, canvasItems.length);
      case 'creative_canvas':
        if (isSpecificItem && selectedSingleItem) {
          return cd.summarySingleCanvas(selectedSingleItem.rawTitle);
        }
        return cd.summaryCanvases(creativeCanvases.length);
      case 'creative_preview':
        if (isSpecificItem && selectedSingleItem) {
          return cd.summarySinglePreview(selectedSingleItem.rawTitle);
        }
        return cd.summaryPreviews(creativePreviews.length, aiSummariesCount);
      case 'personal_templates':
        if (isSpecificItem && selectedSingleItem) {
          return cd.summarySingleTemplate(selectedSingleItem.rawTitle);
        }
        return cd.summaryPersonalTemplates(personalTemplates.length);
      case 'versions':
        return cd.summaryRecords(creativeVersions.length);
      case 'references':
        return cd.summaryRecords(sourceReferences.length);
      case 'journal':
        return cd.summaryRecords(journalEntries.length);
      case 'chat':
        return cd.summaryRecords(chatThreads.length);
      case 'archive':
        return cd.summaryRecords(archiveRecords.length);
      case 'research_library':
        return cd.summaryRecords(researchRecords.length);
    }
  }, [
    mode,
    feature,
    isSpecificItem,
    selectedSingleItem,
    totalUserRecords,
    messySpaces.length,
    canvasItems.length,
    creativeCanvases.length,
    creativePreviews.length,
    personalTemplates.length,
    creativeVersions.length,
    sourceReferences.length,
    researchRecords.length,
    journalEntries.length,
    chatThreads.length,
    archiveRecords.length,
    cd,
  ]);

  const targetCount = useMemo(() => {
    if (mode === 'all') return totalUserRecords;
    if (isSpecificItem && selectedSingleItem) {
      return feature === 'messy_space' ? 1 + selectedSingleItem.childCount : 1;
    }
    switch (feature) {
      case 'messy_space':
        return messySpaces.length + canvasItems.length;
      case 'creative_canvas':
        return creativeCanvases.length;
      case 'creative_preview':
        return creativePreviews.length + aiSummariesCount;
      case 'personal_templates':
        return personalTemplates.length;
      case 'versions':
        return creativeVersions.length;
      case 'references':
        return sourceReferences.length;
      case 'journal':
        return journalEntries.length;
      case 'chat':
        return chatThreads.length;
      case 'archive':
        return archiveRecords.length;
      case 'research_library':
        return researchRecords.length;
    }
  }, [
    mode,
    totalUserRecords,
    isSpecificItem,
    selectedSingleItem,
    feature,
    messySpaces.length,
    canvasItems.length,
    creativeCanvases.length,
    creativePreviews.length,
    personalTemplates.length,
    creativeVersions.length,
    sourceReferences.length,
    researchRecords.length,
    journalEntries.length,
    chatThreads.length,
    archiveRecords.length,
  ]);

  if (!open) return null;

  const handleQuickBackup = async () => {
    setBackupBusy(true);
    setBackupSaved(false);
    setErrorMsg(null);
    try {
      const allCategories: ExportCategory[] = [
        'canvas',
        'creative_canvas',
        'preview',
        'personal_templates',
        'versions',
        'references',
        'journal',
        'chat',
        'archive',
        'research_library',
        'settings',
      ];
      const { blob, filename } = await exportWorkspaceData({
        scope: 'full',
        categories: allCategories,
        format: 'zip',
        selectedSpaceIds: messySpaces.map((s) => s.id),
        selectedCanvasIds: canvasItems.map((i) => i.id),
        selectedCreativeCanvasIds: creativeCanvases.map((c) => c.id),
        selectedPreviewIds: creativePreviews.map((p) => p.id),
        selectedPersonalTemplateIds: personalTemplates.map((tp) => tp.id),
        selectedThreadIds: chatThreads.map((th) => th.id),
        selectedArchiveIds: archiveRecords.map((a) => a.id),
        selectedVersionIds: creativeVersions.map((v) => v.id),
        selectedReferenceIds: sourceReferences.map((r) => r.id),
        selectedJournalIds: journalEntries.map((j) => j.id),
        language,
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setBackupSaved(true);
    } catch {
      setErrorMsg(cd.errorFailed);
    } finally {
      setBackupBusy(false);
    }
  };

  const handleExecuteClear = async () => {
    if (mode === 'all' && confirmPhrase.trim() !== FULL_CLEAR_CONFIRM_PHRASE) {
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      const report =
        mode === 'all'
          ? await clearAllUserDataExplicit()
          : await clearFeatureDataExplicit({
              feature,
              itemId: isSpecificItem ? selectedItemId : undefined,
            });
      await onCleared(report);
      onClose();
    } catch {
      setErrorMsg(cd.errorFailed);
    } finally {
      setBusy(false);
    }
  };

  const canProceedToConfirm = targetCount > 0 && (mode === 'all' || !isSpecificItem || Boolean(selectedItemId));
  const modeBPhraseValid = confirmPhrase.trim() === FULL_CLEAR_CONFIRM_PHRASE;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={headingId}
      style={viewportStyle}
      className="fixed inset-x-0 top-0 z-50 h-[100dvh] flex items-center justify-center bg-black/50 backdrop-blur-[2px] p-2.5 sm:p-4 pb-[max(0.625rem,env(safe-area-inset-bottom))]"
      onClick={() => {
        if (!busy) onClose();
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl max-h-full sm:max-h-[90dvh] overflow-hidden rounded-2xl bg-white dark:bg-[#1E201D] border border-[#1E1F1C]/12 dark:border-white/15 shadow-2xl text-[#1E1F1C] dark:text-[#ECEAE4] flex flex-col"
      >
        {/* Header */}
        <div className="shrink-0 flex items-start justify-between gap-3 px-4 py-3 sm:px-5 sm:py-4 border-b border-[#1E1F1C]/10 dark:border-white/10">
          <div className="min-w-0">
            <h3 id={headingId} className="text-base font-semibold tracking-tight">
              {cd.modalTitle}
            </h3>
            <p className="text-xs text-[#5D5B55] dark:text-[#A8A49B] mt-1 leading-relaxed">
              {cd.modalSubtitle}
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label={cd.closeBtn}
            className="shrink-0 p-1.5 rounded-lg text-[#5D5B55] dark:text-[#A8A49B] hover:bg-[#EFECE5] dark:hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2F5E4E] cursor-pointer disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div
          ref={bodyRef}
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-3.5 sm:space-y-4"
        >
          {step === 'select' ? (
            <>
              {/* Mode Selector: Mode A vs Mode B */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setMode('feature');
                    setErrorMsg(null);
                  }}
                  className={`text-left p-3.5 rounded-xl border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2F5E4E] ${
                    mode === 'feature'
                      ? 'bg-[#2F5E4E]/8 dark:bg-[#78C4A8]/10 border-[#2F5E4E] dark:border-[#78C4A8]'
                      : 'bg-[#FAF9F5] dark:bg-[#171816] border-[#1E1F1C]/10 dark:border-white/10 hover:border-[#1E1F1C]/25 dark:hover:border-white/25'
                  }`}
                >
                  <div className="text-xs font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                    {cd.modeALabel}
                  </div>
                  <p className="text-[11px] text-[#5D5B55] dark:text-[#A8A49B] mt-1 leading-relaxed">
                    {cd.modeADesc}
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setMode('all');
                    setErrorMsg(null);
                  }}
                  className={`text-left p-3.5 rounded-xl border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600 ${
                    mode === 'all'
                      ? 'bg-red-50 dark:bg-red-950/30 border-red-700/60 dark:border-red-500/60'
                      : 'bg-[#FAF9F5] dark:bg-[#171816] border-[#1E1F1C]/10 dark:border-white/10 hover:border-red-700/40 dark:hover:border-red-500/40'
                  }`}
                >
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-red-800 dark:text-red-300">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>{cd.modeBLabel}</span>
                  </div>
                  <p className="text-[11px] text-[#5D5B55] dark:text-[#A8A49B] mt-1 leading-relaxed">
                    {cd.modeBDesc}
                  </p>
                </button>
              </div>

              {/* Mode A Controls */}
              {mode === 'feature' && (
                <div className="space-y-3 rounded-xl bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/10 dark:border-white/10 p-3.5">
                  <div>
                    <label className="block text-xs font-medium text-[#1E1F1C] dark:text-[#ECEAE4] mb-1.5">
                      {cd.selectFeatureLabel}
                    </label>
                    <select
                      value={feature}
                      onChange={(e) => {
                        setFeature(e.target.value as ClearFeatureTarget);
                        setFeatureScope('all');
                        setErrorMsg(null);
                      }}
                      className="w-full px-3 py-2 text-xs rounded-lg bg-white dark:bg-[#232522] border border-[#1E1F1C]/15 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2F5E4E]"
                    >
                      {featureOptions.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.id === 'research_library'
                            ? t.nav.researchLibrary
                            : cd.featureLabels[opt.id]}{' '}
                          ({opt.count})
                        </option>
                      ))}
                    </select>
                  </div>

                  {supportsSpecificItem && (
                    <div className="space-y-2 pt-1">
                      <div className="flex flex-wrap gap-2">
                        <label className="flex items-center gap-1.5 text-xs cursor-pointer">
                          <input
                            type="radio"
                            name="clear-feature-scope"
                            checked={featureScope === 'all'}
                            onChange={() => setFeatureScope('all')}
                            className="accent-[#2F5E4E]"
                          />
                          <span>{cd.scopeAllInFeature}</span>
                        </label>
                        <label
                          className={`flex items-center gap-1.5 text-xs ${
                            selectableItems.length === 0
                              ? 'opacity-45 cursor-not-allowed'
                              : 'cursor-pointer'
                          }`}
                        >
                          <input
                            type="radio"
                            name="clear-feature-scope"
                            disabled={selectableItems.length === 0}
                            checked={featureScope === 'specific'}
                            onChange={() => setFeatureScope('specific')}
                            className="accent-[#2F5E4E]"
                          />
                          <span>{cd.scopeSpecificItem}</span>
                        </label>
                      </div>

                      {featureScope === 'specific' && (
                        <div>
                          <label className="block text-[11px] font-medium text-[#5D5B55] dark:text-[#A8A49B] mb-1">
                            {cd.selectItemLabel}
                          </label>
                          {selectableItems.length > 0 ? (
                            <select
                              value={selectedItemId}
                              onChange={(e) => setSelectedItemId(e.target.value)}
                              className="w-full px-3 py-2 text-xs rounded-lg bg-white dark:bg-[#232522] border border-[#1E1F1C]/15 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2F5E4E]"
                            >
                              {selectableItems.map((item) => (
                                <option key={item.id} value={item.id}>
                                  {item.label}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <p className="text-xs text-[#6E6C66] dark:text-[#9D9A93]">
                              {cd.noItemsInFeature}
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {targetCount === 0 && (
                    <p className="text-xs text-[#6E6C66] dark:text-[#9D9A93]">
                      {cd.noItemsInFeature}
                    </p>
                  )}
                </div>
              )}

              {/* Deletion vs Preservation Preview */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div
                  className={`rounded-xl p-3 border ${
                    mode === 'all'
                      ? 'bg-red-50/70 dark:bg-red-950/20 border-red-700/25 dark:border-red-500/30'
                      : 'bg-amber-50/70 dark:bg-amber-950/20 border-amber-700/20 dark:border-amber-500/25'
                  }`}
                >
                  <div className="font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] mb-1.5">
                    {cd.willDeleteTitle}
                  </div>
                  <p className="text-[11px] text-[#4F4D47] dark:text-[#D5D1C8] leading-relaxed">
                    {deletionSummaryText}
                  </p>
                  {mode === 'all' && (
                    <ul className="mt-2 space-y-1 text-[11px] text-[#5D5B55] dark:text-[#B5B0A6] list-disc pl-4">
                      {cd.modeBAllIncludedList.map((line) => (
                        <li key={line}>{line}</li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="rounded-xl p-3 bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/10 dark:border-white/10">
                  <div className="flex items-center gap-1.5 font-semibold text-[#2F5E4E] dark:text-[#78C4A8] mb-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                    <span>{cd.willPreserveTitle}</span>
                  </div>
                  <ul className="space-y-1 text-[11px] text-[#4F4D47] dark:text-[#C2BEB5] list-disc pl-4 leading-relaxed">
                    <li>{cd.preserveBuiltInTemplates}</li>
                    {mode === 'feature' && <li>{cd.preserveOtherFeatures}</li>}
                    <li>{cd.preserveAppPreferences}</li>
                    <li>{cd.preserveOfflineApp}</li>
                  </ul>
                </div>
              </div>
            </>
          ) : (
            /* Step 2: Explicit Multi-Step Confirmation */
            <div className="space-y-3.5">
              <div
                className={`rounded-xl p-3.5 border ${
                  mode === 'all'
                    ? 'bg-red-50 dark:bg-red-950/30 border-red-700/40 dark:border-red-500/40'
                    : 'bg-amber-50 dark:bg-amber-950/25 border-amber-700/35 dark:border-amber-500/35'
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <AlertTriangle
                    className={`w-4 h-4 shrink-0 mt-0.5 ${
                      mode === 'all'
                        ? 'text-red-700 dark:text-red-400'
                        : 'text-amber-700 dark:text-amber-400'
                    }`}
                  />
                  <div className="space-y-1">
                    <div className="text-xs font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                      {mode === 'all'
                        ? cd.confirmStepModeBTitle
                        : cd.confirmStepTitle}
                    </div>
                    <p className="text-xs text-[#3C3B36] dark:text-[#E2DFD7] font-medium">
                      {deletionSummaryText}
                    </p>
                    <p className="text-[11px] text-[#5D5B55] dark:text-[#C2BEB5] leading-relaxed">
                      {cd.irreversibleWarning}
                    </p>
                  </div>
                </div>
              </div>

              <div className="rounded-xl p-3 bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/10 dark:border-white/10 text-xs">
                <div className="flex items-center gap-1.5 font-medium text-[#2F5E4E] dark:text-[#78C4A8] mb-1">
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                  <span>{cd.willPreserveTitle}</span>
                </div>
                <ul className="space-y-1 text-[11px] text-[#5D5B55] dark:text-[#A8A49B] list-disc pl-4">
                  <li>{cd.preserveBuiltInTemplates}</li>
                  {mode === 'feature' && <li>{cd.preserveOtherFeatures}</li>}
                  <li>{cd.preserveAppPreferences}</li>
                  <li>{cd.preserveOfflineApp}</li>
                </ul>
              </div>

              {mode === 'all' && (
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-[#1E1F1C] dark:text-[#ECEAE4]">
                    {cd.typePhraseLabel(FULL_CLEAR_CONFIRM_PHRASE)}
                  </label>
                  <input
                    type="text"
                    value={confirmPhrase}
                    onChange={(e) => setConfirmPhrase(e.target.value)}
                    onFocus={(e) => {
                      const el = e.currentTarget;
                      window.setTimeout(() => {
                        el.scrollIntoView({ block: 'center', behavior: 'smooth' });
                      }, 150);
                    }}
                    placeholder={cd.typePhrasePlaceholder}
                    autoComplete="off"
                    spellCheck={false}
                    className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-red-700/35 dark:border-red-500/40 text-[#1E1F1C] dark:text-[#ECEAE4] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600"
                  />
                </div>
              )}
            </div>
          )}

          {/* Non-blocking Backup Reminder */}
          <div className="rounded-xl bg-[#EFECE5]/70 dark:bg-[#252724] border border-[#1E1F1C]/10 dark:border-white/10 px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 text-xs">
            <span className="text-[#4F4D47] dark:text-[#D5D1C8]">
              {cd.backupReminder}
            </span>
            <div className="flex items-center gap-2 shrink-0 self-start sm:self-auto">
              {backupSaved && (
                <CheckCircle2 className="w-3.5 h-3.5 text-[#2F5E4E] dark:text-[#78C4A8]" />
              )}
              <button
                type="button"
                disabled={backupBusy || busy || totalUserRecords === 0}
                onClick={() => void handleQuickBackup()}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#1B1D1A] border border-[#1E1F1C]/15 dark:border-white/15 hover:bg-[#FAF9F5] dark:hover:bg-white/10 text-[11px] font-medium text-[#1E1F1C] dark:text-[#ECEAE4] disabled:opacity-40 cursor-pointer"
              >
                <Download className="w-3 h-3" />
                <span>{backupBusy ? cd.exportingBackupBtn : cd.quickBackupBtn}</span>
              </button>
            </div>
          </div>

          {errorMsg && (
            <div className="rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-700/30 dark:border-red-500/30 px-3 py-2 text-xs text-red-800 dark:text-red-300">
              {errorMsg}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="shrink-0 flex items-center justify-between gap-2.5 px-4 py-3 sm:px-5 sm:py-3.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] border-t border-[#1E1F1C]/10 dark:border-white/10 bg-[#FAF9F5] dark:bg-[#171816] rounded-b-2xl">
          {step === 'select' ? (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={onClose}
                className="shrink-0 min-h-[44px] sm:min-h-0 px-4 sm:px-3.5 py-2 text-xs rounded-lg border border-[#1E1F1C]/15 dark:border-white/15 bg-white dark:bg-[#232522] text-[#4F4D47] dark:text-[#D5D1C8] hover:bg-[#EFECE5] dark:hover:bg-white/10 cursor-pointer disabled:opacity-40"
              >
                {cd.closeBtn}
              </button>
              <button
                type="button"
                disabled={!canProceedToConfirm}
                onClick={() => {
                  setConfirmPhrase('');
                  setStep('confirm');
                }}
                className={`flex-1 sm:flex-initial min-w-0 min-h-[44px] sm:min-h-0 px-4 py-2 text-xs font-medium text-center leading-tight rounded-lg text-white disabled:opacity-40 cursor-pointer ${
                  mode === 'all'
                    ? 'bg-red-700 hover:bg-red-800'
                    : 'bg-[#1E1F1C] hover:bg-[#333530] dark:bg-[#ECEAE4] dark:text-[#1E1F1C] dark:hover:bg-white'
                }`}
              >
                {cd.continueToConfirmBtn}
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setStep('select');
                  setErrorMsg(null);
                }}
                className="shrink-0 min-h-[44px] sm:min-h-0 px-4 sm:px-3.5 py-2 text-xs rounded-lg border border-[#1E1F1C]/15 dark:border-white/15 bg-white dark:bg-[#232522] text-[#4F4D47] dark:text-[#D5D1C8] hover:bg-[#EFECE5] dark:hover:bg-white/10 disabled:opacity-40 cursor-pointer"
              >
                {cd.backToSelectBtn}
              </button>
              <button
                type="button"
                disabled={busy || (mode === 'all' && !modeBPhraseValid)}
                onClick={() => void handleExecuteClear()}
                className={`flex-1 sm:flex-initial min-w-0 min-h-[44px] sm:min-h-0 flex items-center justify-center gap-1.5 px-3.5 sm:px-4 py-2 text-xs font-medium text-center leading-tight rounded-lg text-white disabled:opacity-40 cursor-pointer ${
                  mode === 'all'
                    ? 'bg-red-700 hover:bg-red-800'
                    : 'bg-amber-700 hover:bg-amber-800'
                }`}
              >
                <Trash2 className="w-3.5 h-3.5 shrink-0" />
                <span className="break-words">
                  {busy
                    ? cd.clearingBtn
                    : mode === 'all'
                      ? cd.confirmModeBBtn
                      : cd.confirmModeABtn}
                </span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
