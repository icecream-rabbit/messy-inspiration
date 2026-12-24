import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  History,
  RotateCcw,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext';
import { getBulkAndMigrationCopy } from '../../i18n/bulkAndMigrationCopy';
import {
  MigrationBatchRecord,
  MigrationDirection,
  ReferenceAssetRecord,
  ResearchRecord,
  SourceReferenceRecord,
  WorkspaceMode,
} from '../../types/models';
import {
  AtomicMigrationCommitPayload,
  clearMigrationBatchHistory,
  commitAndVerifyWorkspaceMigration,
  executeWorkspaceMigration,
  MigrationDuplicatePolicy,
  MigrationExecutionResult,
  MigrationRollbackResult,
  MigrationVerificationReport,
  PersistedMigrationState,
  planWorkspaceMigration,
  rollbackMigrationBatch,
  shouldResetMigrationModalState,
} from '../../services/workspaceMigrationService';
import { countAssetOwnership } from '../../services/referenceAssets';

export interface WorkspaceMigrationModalProps {
  open: boolean;
  defaultDirection: MigrationDirection;
  workspaceMode: WorkspaceMode;
  sourceReferences: SourceReferenceRecord[];
  researchRecords: ResearchRecord[];
  referenceAssets: ReferenceAssetRecord[];
  selectedSourceIds?: string[];
  filteredSourceIds?: string[];
  migrationBatches: MigrationBatchRecord[];
  onSaveSourceReferencesBatch: (records: SourceReferenceRecord[]) => Promise<void>;
  onDeleteSourceReferencesBatch: (ids: string[]) => Promise<void>;
  onSaveResearchRecordsBatch: (records: ResearchRecord[]) => Promise<void>;
  onDeleteResearchRecordsBatch: (ids: string[]) => Promise<void>;
  onSaveMigrationBatches: (batches: MigrationBatchRecord[]) => Promise<void>;
  onCommitMigrationAtomic?: (payload: AtomicMigrationCommitPayload) => Promise<void>;
  onReadPersistedMigrationState?: () => Promise<PersistedMigrationState>;
  onClose: () => void;
}

type ModalTab = 'migrate' | 'history';
type ScopeMode = 'selected' | 'filtered' | 'all';

export const WorkspaceMigrationModal: React.FC<WorkspaceMigrationModalProps> = ({
  open,
  defaultDirection,
  workspaceMode,
  sourceReferences,
  researchRecords,
  referenceAssets,
  selectedSourceIds = [],
  filteredSourceIds = [],
  migrationBatches,
  onSaveSourceReferencesBatch,
  onDeleteSourceReferencesBatch,
  onSaveResearchRecordsBatch,
  onDeleteResearchRecordsBatch,
  onSaveMigrationBatches,
  onCommitMigrationAtomic,
  onReadPersistedMigrationState,
  onClose,
}) => {
  const { language } = useI18n();
  const c = getBulkAndMigrationCopy(language).migration;

  const [tab, setTab] = useState<ModalTab>('migrate');
  const [direction, setDirection] = useState<MigrationDirection>(defaultDirection);
  const [scope, setScope] = useState<ScopeMode>(
    selectedSourceIds.length > 0
      ? 'selected'
      : filteredSourceIds.length > 0
        ? 'filtered'
        : 'all'
  );
  const [duplicatePolicy, setDuplicatePolicy] =
    useState<MigrationDuplicatePolicy>('skip');
  const [flattenFolders, setFlattenFolders] = useState(false);
  const [confirmAck, setConfirmAck] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [execResult, setExecResult] = useState<MigrationExecutionResult | null>(null);
  const [verification, setVerification] =
    useState<MigrationVerificationReport | null>(null);
  const [trashDoneCount, setTrashDoneCount] = useState<number | null>(null);
  const [trashBusy, setTrashBusy] = useState(false);

  const [confirmRollbackId, setConfirmRollbackId] = useState<string | null>(null);
  const [rollbackResult, setRollbackResult] = useState<MigrationRollbackResult | null>(null);
  const [confirmClearHistory, setConfirmClearHistory] = useState(false);

  const wasOpenRef = useRef(false);

  useEffect(() => {
    const shouldReset = shouldResetMigrationModalState({
      wasOpen: wasOpenRef.current,
      isOpen: open,
      busy,
      trashBusy,
    });
    wasOpenRef.current = open;
    if (!shouldReset) return;

    setTab('migrate');
    setDirection(defaultDirection);
    setScope(
      selectedSourceIds.length > 0
        ? 'selected'
        : filteredSourceIds.length > 0
          ? 'filtered'
          : 'all'
    );
    setDuplicatePolicy('skip');
    setFlattenFolders(false);
    setConfirmAck(false);
    setErrorMsg(null);
    setExecResult(null);
    setVerification(null);
    setTrashDoneCount(null);
    setConfirmRollbackId(null);
    setRollbackResult(null);
    setConfirmClearHistory(false);
  }, [
    open,
    busy,
    trashBusy,
    defaultDirection,
    selectedSourceIds.length,
    filteredSourceIds.length,
  ]);

  const activeTracker = useMemo(
    () => sourceReferences.filter((r) => !r.isDeleted),
    [sourceReferences]
  );
  const activeResearch = useMemo(
    () => researchRecords.filter((r) => !r.isDeleted),
    [researchRecords]
  );

  const scopedSources = useMemo(() => {
    const base =
      direction === 'tracker_to_research' ? activeTracker : activeResearch;
    // Selected/filtered IDs only apply to the workspace that opened the modal
    const scopeMatchesDefault = direction === defaultDirection;
    if (scopeMatchesDefault && scope === 'selected' && selectedSourceIds.length > 0) {
      const idSet = new Set(selectedSourceIds);
      return base.filter((r) => idSet.has(r.id));
    }
    if (scopeMatchesDefault && scope === 'filtered' && filteredSourceIds.length > 0) {
      const idSet = new Set(filteredSourceIds);
      return base.filter((r) => idSet.has(r.id));
    }
    return base;
  }, [
    direction,
    defaultDirection,
    scope,
    selectedSourceIds,
    filteredSourceIds,
    activeTracker,
    activeResearch,
  ]);

  const plan = useMemo(
    () =>
      planWorkspaceMigration({
        direction,
        sourceTrackerRecords:
          direction === 'tracker_to_research'
            ? (scopedSources as SourceReferenceRecord[])
            : undefined,
        sourceResearchRecords:
          direction === 'research_to_tracker'
            ? (scopedSources as ResearchRecord[])
            : undefined,
        destinationTrackerRecords: sourceReferences,
        destinationResearchRecords: researchRecords,
        referenceAssets,
        duplicatePolicy,
        flattenFolders,
        currentMode: workspaceMode,
      }),
    [
      direction,
      scopedSources,
      sourceReferences,
      researchRecords,
      referenceAssets,
      duplicatePolicy,
      flattenFolders,
      workspaceMode,
    ]
  );

  if (!open) return null;

  const directMappings = plan.fieldMatrix.filter((m) => m.kind === 'direct');
  const extraMappings = plan.fieldMatrix.filter((m) => m.kind === 'migratedExtras');
  const excludedMappings = plan.fieldMatrix.filter((m) => m.kind === 'excluded');
  const actionableCount = plan.summary.createCount + plan.summary.updateCount;

  const handleExecute = async () => {
    if (!confirmAck || actionableCount === 0) return;
    setBusy(true);
    setErrorMsg(null);
    setExecResult(null);
    setVerification(null);
    setTrashDoneCount(null);

    try {
      const res = executeWorkspaceMigration({
        plan,
        sourceTrackerRecords:
          direction === 'tracker_to_research'
            ? (scopedSources as SourceReferenceRecord[])
            : undefined,
        sourceResearchRecords:
          direction === 'research_to_tracker'
            ? (scopedSources as ResearchRecord[])
            : undefined,
        destinationTrackerRecords: sourceReferences,
        destinationResearchRecords: researchRecords,
        existingBatches: migrationBatches,
      });

      const commitOutcome = await commitAndVerifyWorkspaceMigration({
        result: res,
        sourceTrackerRecords:
          direction === 'tracker_to_research'
            ? (scopedSources as SourceReferenceRecord[])
            : undefined,
        sourceResearchRecords:
          direction === 'research_to_tracker'
            ? (scopedSources as ResearchRecord[])
            : undefined,
        previousTrackerRecords: sourceReferences,
        previousResearchRecords: researchRecords,
        referenceAssets,
        commitAtomic: onCommitMigrationAtomic,
        saveSourceReferencesBatch: onSaveSourceReferencesBatch,
        deleteSourceReferencesBatch: onDeleteSourceReferencesBatch,
        saveResearchRecordsBatch: onSaveResearchRecordsBatch,
        deleteResearchRecordsBatch: onDeleteResearchRecordsBatch,
        saveMigrationBatches: onSaveMigrationBatches,
        readPersistedState: onReadPersistedMigrationState,
      });

      if (!commitOutcome.ok) {
        const extraWarnings = commitOutcome.warnings.join(' ');
        setErrorMsg(
          [commitOutcome.errorMessage, extraWarnings].filter(Boolean).join(' ')
        );
        if (commitOutcome.verification) {
          setExecResult(res);
          setVerification(commitOutcome.verification);
        }
        setConfirmAck(false);
        return;
      }

      setExecResult(res);
      setVerification(commitOutcome.verification);
      setConfirmAck(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleTrashOriginals = async () => {
    if (!execResult || !verification?.ok) return;
    setTrashBusy(true);
    setErrorMsg(null);
    try {
      const migratedSrcIds = new Set(
        execResult.batch.items
          .filter((it) => it.action === 'created' || it.action === 'updated')
          .map((it) => it.sourceRecordId)
      );
      const now = Date.now();
      if (execResult.batch.direction === 'tracker_to_research') {
        const toTrash = sourceReferences
          .filter((r) => migratedSrcIds.has(r.id) && !r.isDeleted)
          .map((r) => ({ ...r, isDeleted: true, deletedAt: now }));
        if (toTrash.length > 0) {
          // Soft-deleting originals sets isDeleted=true and never removes asset Blobs.
          // Check remaining ownership excluding the records being trashed so shared
          // assets stay verified across active and trashed records in both stores.
          const excludeTrackerIds = new Set(toTrash.map((r) => r.id));
          const checkedAssetIds = new Set<string>();
          for (const rec of toTrash) {
            if (!rec.assetId || checkedAssetIds.has(rec.assetId)) continue;
            checkedAssetIds.add(rec.assetId);
            const ownership = countAssetOwnership(
              rec.assetId,
              sourceReferences,
              researchRecords,
              excludeTrackerIds
            );
            if (!ownership.isShared) {
              // Asset remains stored safely; original enters Trash (soft-delete only).
              void ownership.totalRefs;
            }
          }
          await onSaveSourceReferencesBatch(toTrash);
        }
        setTrashDoneCount(toTrash.length);
      } else {
        const toTrash = researchRecords
          .filter((r) => migratedSrcIds.has(r.id) && !r.isDeleted)
          .map((r) => ({ ...r, isDeleted: true, deletedAt: now }));
        if (toTrash.length > 0) {
          const excludeResearchIds = new Set(toTrash.map((r) => r.id));
          const checkedAssetIds = new Set<string>();
          for (const rec of toTrash) {
            if (!rec.assetId || checkedAssetIds.has(rec.assetId)) continue;
            checkedAssetIds.add(rec.assetId);
            const ownership = countAssetOwnership(
              rec.assetId,
              sourceReferences,
              researchRecords,
              new Set(),
              excludeResearchIds
            );
            if (!ownership.isShared) {
              // Asset remains stored safely; original enters Trash (soft-delete only).
              void ownership.totalRefs;
            }
          }
          await onSaveResearchRecordsBatch(toTrash);
        }
        setTrashDoneCount(toTrash.length);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setTrashBusy(false);
    }
  };

  const handleRollback = async (batchId: string) => {
    setBusy(true);
    setErrorMsg(null);
    setRollbackResult(null);
    try {
      const rb = rollbackMigrationBatch({
        batchId,
        existingBatches: migrationBatches,
        sourceReferences,
        researchRecords,
      });

      if (onCommitMigrationAtomic) {
        await onCommitMigrationAtomic({
          trackerRecords: rb.restoredTrackerRecords,
          researchRecords: rb.restoredResearchRecords,
          deletedTrackerIds: rb.deletedTrackerIds,
          deletedResearchIds: rb.deletedResearchIds,
          migrationBatches: rb.allBatches,
        });
      } else {
        if (rb.deletedTrackerIds.length > 0) {
          await onDeleteSourceReferencesBatch(rb.deletedTrackerIds);
        }
        if (rb.deletedResearchIds.length > 0) {
          await onDeleteResearchRecordsBatch(rb.deletedResearchIds);
        }
        if (rb.restoredTrackerRecords.length > 0) {
          await onSaveSourceReferencesBatch(rb.restoredTrackerRecords);
        }
        if (rb.restoredResearchRecords.length > 0) {
          await onSaveResearchRecordsBatch(rb.restoredResearchRecords);
        }
        await onSaveMigrationBatches(rb.allBatches);
      }

      setRollbackResult(rb);
      setConfirmRollbackId(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleClearHistory = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const cleared = clearMigrationBatchHistory({
        existingBatches: migrationBatches,
        confirmed: true,
      });
      await onSaveMigrationBatches(cleared.batches);
      setConfirmClearHistory(false);
      setRollbackResult(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const statusLabel = (s: MigrationBatchRecord['status']) => {
    switch (s) {
      case 'completed':
        return c.statusCompleted;
      case 'partial':
        return c.statusPartial;
      case 'rolled_back':
        return c.statusRolledBack;
      case 'partially_rolled_back':
        return c.statusPartiallyRolledBack;
    }
  };

  const statusCls = (s: MigrationBatchRecord['status']) =>
    s === 'completed'
      ? 'bg-[#EBF2EF] dark:bg-[#22352E] text-[#2F5E4E] dark:text-[#88C7B0]'
      : s === 'rolled_back'
        ? 'bg-[#E8EEF2] dark:bg-[#223038] text-[#4C6473] dark:text-[#8EB6CC]'
        : 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-200';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-4">
      <div className="w-full max-w-3xl max-h-[90vh] flex flex-col rounded-xl bg-[#FAF9F5] dark:bg-[#1C1D1B] border border-[#1E1F1C]/15 dark:border-white/15 shadow-2xl overflow-hidden text-xs">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-[#1E1F1C]/10 dark:border-white/10">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <ArrowLeftRight className="w-4 h-4 text-[#2F5E4E] dark:text-[#88C7B0] shrink-0" />
              <h3 className="text-base font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                {c.title}
              </h3>
            </div>
            <p className="text-[11.5px] text-[#6E6C66] dark:text-[#9D9A93] mt-0.5">
              {c.subtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md hover:bg-[#EFECE5] dark:hover:bg-[#2A2C29] text-[#6E6C66] dark:text-[#9D9A93] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex items-center gap-1 px-5 pt-3 border-b border-[#1E1F1C]/10 dark:border-white/10">
          <button
            type="button"
            onClick={() => setTab('migrate')}
            className={`px-3 py-2 font-medium border-b-2 cursor-pointer flex items-center gap-1.5 ${
              tab === 'migrate'
                ? 'border-[#2F5E4E] text-[#2F5E4E] dark:text-[#88C7B0]'
                : 'border-transparent text-[#6E6C66] dark:text-[#9D9A93]'
            }`}
          >
            <ArrowLeftRight className="w-3.5 h-3.5" />
            <span>{c.tabMigrate}</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('history')}
            className={`px-3 py-2 font-medium border-b-2 cursor-pointer flex items-center gap-1.5 ${
              tab === 'history'
                ? 'border-[#2F5E4E] text-[#2F5E4E] dark:text-[#88C7B0]'
                : 'border-transparent text-[#6E6C66] dark:text-[#9D9A93]'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>
              {c.tabHistory} ({migrationBatches.length})
            </span>
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {errorMsg && (
            <div className="rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-300/60 dark:border-red-800/50 p-3 text-red-800 dark:text-red-200 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {tab === 'migrate' ? (
            <>
              {workspaceMode === 'anti_ai' && (
                <div className="rounded-lg bg-[#EBF2EF] dark:bg-[#22352E] border border-[#2F5E4E]/25 p-3 text-[#264D40] dark:text-[#B4DFCF] flex items-start gap-2">
                  <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold">{c.antiAiBannerTitle}</div>
                    <p className="mt-0.5 text-[11px]">{c.antiAiBannerBody}</p>
                  </div>
                </div>
              )}

              <div className="rounded-lg bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-3 text-[11.5px] text-[#4F4D47] dark:text-[#C2BEB5]">
                {c.copyFirstNotice}
              </div>

              {/* Direction & Options */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="font-medium text-[#1E1F1C] dark:text-[#ECEAE4]">
                    {c.directionLabel}
                  </span>
                  <select
                    value={direction}
                    onChange={(e) => {
                      setDirection(e.target.value as MigrationDirection);
                      setConfirmAck(false);
                      setExecResult(null);
                      setVerification(null);
                      setTrashDoneCount(null);
                    }}
                    className="w-full px-2.5 py-1.5 rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/15 dark:border-white/15"
                  >
                    <option value="tracker_to_research">
                      {c.dirTrackerToResearch}
                    </option>
                    <option value="research_to_tracker">
                      {c.dirResearchToTracker}
                    </option>
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="font-medium text-[#1E1F1C] dark:text-[#ECEAE4]">
                    {c.duplicatePolicyLabel}
                  </span>
                  <select
                    value={duplicatePolicy}
                    onChange={(e) => {
                      setDuplicatePolicy(e.target.value as MigrationDuplicatePolicy);
                      setConfirmAck(false);
                    }}
                    className="w-full px-2.5 py-1.5 rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/15 dark:border-white/15"
                  >
                    <option value="skip">{c.dupSkip}</option>
                    <option value="update_existing">{c.dupUpdate}</option>
                    <option value="keep_both">{c.dupKeepBoth}</option>
                  </select>
                </label>
              </div>

              {/* Scope */}
              <div className="space-y-1.5">
                <div className="font-medium text-[#1E1F1C] dark:text-[#ECEAE4]">
                  {c.scopeLabel}
                </div>
                <div className="flex flex-wrap gap-3">
                  {direction === defaultDirection && selectedSourceIds.length > 0 && (
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="radio"
                        checked={scope === 'selected'}
                        onChange={() => setScope('selected')}
                        className="accent-[#2F5E4E]"
                      />
                      <span>{c.scopeSelected(selectedSourceIds.length)}</span>
                    </label>
                  )}
                  {direction === defaultDirection && filteredSourceIds.length > 0 && (
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="radio"
                        checked={scope === 'filtered'}
                        onChange={() => setScope('filtered')}
                        className="accent-[#2F5E4E]"
                      />
                      <span>{c.scopeFiltered(filteredSourceIds.length)}</span>
                    </label>
                  )}
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      checked={scope === 'all' || direction !== defaultDirection}
                      onChange={() => setScope('all')}
                      className="accent-[#2F5E4E]"
                    />
                    <span>
                      {c.scopeAll(
                        direction === 'tracker_to_research'
                          ? activeTracker.length
                          : activeResearch.length
                      )}
                    </span>
                  </label>
                </div>
              </div>

              {/* Flatten folders toggle */}
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={flattenFolders}
                  onChange={(e) => setFlattenFolders(e.target.checked)}
                  className="accent-[#2F5E4E]"
                />
                <span>{c.flattenFoldersLabel}</span>
              </label>

              {/* Preview Summary */}
              <div className="rounded-lg bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-3 space-y-2">
                <div className="font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                  {c.previewCountLabel(plan.summary.totalSource)}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center font-tabular">
                  <div className="rounded bg-[#EBF2EF] dark:bg-[#22352E] py-2">
                    <div className="text-base font-semibold text-[#2F5E4E] dark:text-[#88C7B0]">
                      {plan.summary.createCount}
                    </div>
                    <div className="text-[11px] text-[#4F4D47] dark:text-[#C2BEB5]">
                      {c.previewCreate}
                    </div>
                  </div>
                  <div className="rounded bg-[#E8EEF2] dark:bg-[#223038] py-2">
                    <div className="text-base font-semibold text-[#4C6473] dark:text-[#8EB6CC]">
                      {plan.summary.updateCount}
                    </div>
                    <div className="text-[11px] text-[#4F4D47] dark:text-[#C2BEB5]">
                      {c.previewUpdate}
                    </div>
                  </div>
                  <div className="rounded bg-[#EFECE5] dark:bg-[#2A2C29] py-2">
                    <div className="text-base font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                      {plan.summary.skipCount}
                    </div>
                    <div className="text-[11px] text-[#4F4D47] dark:text-[#C2BEB5]">
                      {c.previewSkip}
                    </div>
                  </div>
                  <div className="rounded bg-[#EFECE5] dark:bg-[#2A2C29] py-2">
                    <div className="text-base font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                      {plan.summary.sharedAssetsReused}
                    </div>
                    <div className="text-[11px] text-[#4F4D47] dark:text-[#C2BEB5]">
                      {c.previewAssetsReused}
                    </div>
                  </div>
                </div>
              </div>

              {/* Field Mapping Matrix */}
              <details className="rounded-lg bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-3">
                <summary className="font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] cursor-pointer">
                  {c.fieldMatrixTitle}
                </summary>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mt-3 text-[11px]">
                  <div>
                    <div className="font-semibold text-[#2F5E4E] dark:text-[#88C7B0] mb-1">
                      {c.matrixDirect}
                    </div>
                    <ul className="space-y-0.5 text-[#4F4D47] dark:text-[#C2BEB5]">
                      {directMappings.map((m) => (
                        <li key={m.sourceField}>
                          {m.sourceField} → {m.destinationField}
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <div className="font-semibold text-[#4C6473] dark:text-[#8EB6CC] mb-1">
                      {c.matrixExtras}
                    </div>
                    <ul className="space-y-0.5 text-[#4F4D47] dark:text-[#C2BEB5]">
                      {extraMappings.map((m) => (
                        <li key={m.sourceField}>
                          {m.sourceField} → {m.destinationField}
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <div className="font-semibold text-amber-700 dark:text-amber-300 mb-1">
                      {c.matrixExcluded}
                    </div>
                    <ul className="space-y-0.5 text-[#4F4D47] dark:text-[#C2BEB5]">
                      {excludedMappings.map((m) => (
                        <li key={`${m.sourceField}-${m.destinationField}`}>
                          {m.sourceField} ({m.reason ?? m.destinationField})
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </details>

              {/* Explicit Confirmation Checkbox */}
              {!execResult && (
                <label className="flex items-start gap-2 rounded-lg bg-[#EFECE5]/60 dark:bg-[#2A2C29]/60 p-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={confirmAck}
                    onChange={(e) => setConfirmAck(e.target.checked)}
                    className="accent-[#2F5E4E] mt-0.5"
                  />
                  <span>{c.confirmCheckbox}</span>
                </label>
              )}

              {/* Post-Migration Verification Report */}
              {verification && execResult && (
                <div
                  className={`rounded-lg border p-3 space-y-2 ${
                    verification.ok
                      ? 'bg-[#EBF2EF] dark:bg-[#22352E] border-[#2F5E4E]/30 text-[#264D40] dark:text-[#B4DFCF]'
                      : 'bg-amber-50 dark:bg-amber-950/40 border-amber-300/60 text-amber-900 dark:text-amber-200'
                  }`}
                >
                  <div className="flex items-center gap-2 font-semibold">
                    {verification.ok ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                    )}
                    <span>
                      {c.verifyTitle}: {verification.ok ? c.verifyOk : c.verifyFailed}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 text-[11px]">
                    <div>
                      {c.verifyCounts(
                        verification.expectedCreated + verification.expectedUpdated,
                        verification.actualCreated + verification.actualUpdated
                      )}
                    </div>
                    <div>
                      {c.verifyTimestamps}: {verification.timestampMismatches}
                    </div>
                    <div>
                      {c.verifyAssets}: {verification.missingAssets + verification.assetHashMismatches}
                    </div>
                    {verification.direction === 'research_to_tracker' ? (
                      <div>
                        {c.verifyExcludedAi}: {verification.forbiddenAiLeaks}
                      </div>
                    ) : (
                      <div>
                        {c.verifyBuddyOff}: {verification.nonFalseBuddyNewRecords}
                      </div>
                    )}
                  </div>
                  {verification.issues.length > 0 && (
                    <ul className="list-disc pl-4 text-[11px] space-y-0.5">
                      {verification.issues.slice(0, 10).map((iss, idx) => (
                        <li key={idx}>{iss}</li>
                      ))}
                    </ul>
                  )}

                  {/* Separate Optional Trash Cleanup */}
                  {verification.ok &&
                    verification.actualCreated + verification.actualUpdated > 0 && (
                      <div className="mt-2 pt-2 border-t border-[#2F5E4E]/20 space-y-2">
                        <div className="font-semibold flex items-center gap-1.5">
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>{c.trashCleanupTitle}</span>
                        </div>
                        {trashDoneCount !== null ? (
                          <div className="text-[11px]">
                            {c.trashCleanupDone(trashDoneCount)}
                          </div>
                        ) : (
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-[11px]">
                              {c.trashCleanupBody(
                                verification.actualCreated + verification.actualUpdated
                              )}
                            </span>
                            <button
                              type="button"
                              disabled={trashBusy}
                              onClick={() => void handleTrashOriginals()}
                              className="px-3 py-1 rounded-md border border-amber-600/40 bg-amber-50 dark:bg-amber-950/50 text-amber-900 dark:text-amber-200 font-medium cursor-pointer disabled:opacity-45"
                            >
                              {c.trashCleanupConfirmBtn}
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                </div>
              )}
            </>
          ) : (
            /* Migration History Tab */
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#EFECE5]/70 dark:bg-[#2A2C29]/70 p-3">
                <span className="text-[11px] text-[#4F4D47] dark:text-[#C2BEB5]">
                  {c.historyRetentionNote}
                </span>
                {migrationBatches.length > 0 && (
                  <div className="flex items-center gap-2">
                    {confirmClearHistory ? (
                      <>
                        <span className="text-[11px] text-amber-800 dark:text-amber-200">
                          {c.historyClearConfirm}
                        </span>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleClearHistory()}
                          className="px-2.5 py-1 rounded bg-red-600 text-white font-medium cursor-pointer disabled:opacity-45"
                        >
                          {c.historyClearBtn}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmClearHistory(false)}
                          className="px-2 py-1 rounded bg-white dark:bg-[#232421] border border-[#1E1F1C]/15 dark:border-white/15 cursor-pointer"
                        >
                          ×
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmClearHistory(true)}
                        className="px-2.5 py-1 rounded border border-[#1E1F1C]/15 dark:border-white/15 bg-white dark:bg-[#232421] hover:bg-[#EFECE5] dark:hover:bg-[#323430] cursor-pointer"
                      >
                        {c.historyClearBtn}
                      </button>
                    )}
                  </div>
                )}
              </div>

              {rollbackResult && (
                <div className="rounded-lg bg-[#EBF2EF] dark:bg-[#22352E] border border-[#2F5E4E]/30 p-3 text-[#264D40] dark:text-[#B4DFCF] space-y-1">
                  <div className="font-semibold">
                    {c.rollbackSummary(
                      rollbackResult.deletedTrackerIds.length +
                        rollbackResult.deletedResearchIds.length,
                      rollbackResult.restoredTrackerRecords.length +
                        rollbackResult.restoredResearchRecords.length,
                      rollbackResult.protectedIds.length + rollbackResult.skippedIds.length
                    )}
                  </div>
                  {rollbackResult.protectedIds.length > 0 && (
                    <div className="text-[11px]">
                      {c.rollbackProtectedNote(rollbackResult.protectedIds.length)}
                    </div>
                  )}
                </div>
              )}

              {migrationBatches.length === 0 ? (
                <div className="py-10 text-center text-[#6E6C66] dark:text-[#9D9A93]">
                  {c.historyEmpty}
                </div>
              ) : (
                <div className="space-y-2">
                  {migrationBatches.map((batch) => {
                    const canRollback =
                      batch.status === 'completed' ||
                      batch.status === 'partial' ||
                      batch.status === 'partially_rolled_back';
                    return (
                      <div
                        key={batch.id}
                        className="rounded-lg bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-3 space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                              {batch.direction === 'tracker_to_research'
                                ? c.dirTrackerToResearch
                                : c.dirResearchToTracker}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded text-[10.5px] font-medium ${statusCls(
                                batch.status
                              )}`}
                            >
                              {statusLabel(batch.status)}
                            </span>
                          </div>
                          <span className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93] font-tabular">
                            {new Date(batch.createdAt).toLocaleString()}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#4F4D47] dark:text-[#C2BEB5]">
                          <span>
                            {c.batchMeta(
                              batch.createdCount,
                              batch.updatedCount,
                              batch.skippedCount,
                              batch.failedCount
                            )}
                          </span>
                          {canRollback && (
                            <div className="flex items-center gap-2">
                              {confirmRollbackId === batch.id ? (
                                <>
                                  <span className="text-amber-800 dark:text-amber-200 max-w-xs">
                                    {c.rollbackConfirm}
                                  </span>
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => void handleRollback(batch.id)}
                                    className="px-2.5 py-1 rounded bg-[#2F5E4E] text-white font-medium cursor-pointer disabled:opacity-45"
                                  >
                                    {c.rollbackBtn}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmRollbackId(null)}
                                    className="px-2 py-1 rounded border border-[#1E1F1C]/15 dark:border-white/15 cursor-pointer"
                                  >
                                    ×
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmRollbackId(batch.id)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[#1E1F1C]/15 dark:border-white/15 hover:bg-[#EFECE5] dark:hover:bg-[#2A2C29] cursor-pointer"
                                >
                                  <RotateCcw className="w-3 h-3" />
                                  <span>{c.rollbackBtn}</span>
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 px-5 py-3 border-t border-[#1E1F1C]/10 dark:border-white/10 bg-[#FAF9F5] dark:bg-[#1C1D1B]">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 rounded-md bg-[#EFECE5] dark:bg-[#2A2C29] text-[#1E1F1C] dark:text-[#ECEAE4] cursor-pointer"
          >
            {c.closeBtn}
          </button>
          {tab === 'migrate' && !execResult && (
            <button
              type="button"
              disabled={!confirmAck || actionableCount === 0 || busy}
              onClick={() => void handleExecute()}
              className="px-4 py-1.5 rounded-md bg-[#2F5E4E] hover:bg-[#264D40] text-white font-medium disabled:opacity-45 cursor-pointer"
            >
              {busy ? c.executingLabel : c.executeBtn(actionableCount)}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
