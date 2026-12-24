import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileText,
  FolderOpen,
  Loader2,
  ShieldAlert,
  Upload,
  X,
} from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext';
import { getBulkAndMigrationCopy } from '../../i18n/bulkAndMigrationCopy';
import {
  buildBulkImportPlan,
  BulkImportDestination,
  BulkImportDuplicatePolicy,
  BulkImportExecutionResult,
  BulkImportExistingState,
  BulkImportInputFile,
  BulkImportPlan,
  BulkImportProgressSnapshot,
  BulkImportStorageAdapter,
  executeBulkImportPlan,
  formatBulkImportErrorReportCsv,
  formatBulkImportErrorReportJson,
} from '../../services/bulkImportService';
import {
  ReferenceAssetRecord,
  ResearchRecord,
  SourceReferenceRecord,
} from '../../types/models';

export interface BulkImportModalProps {
  open: boolean;
  defaultDestination: BulkImportDestination;
  sourceReferences: SourceReferenceRecord[];
  researchRecords: ResearchRecord[];
  referenceAssets: ReferenceAssetRecord[];
  onReadExistingPersisted?: () => Promise<BulkImportExistingState>;
  onSaveSourceReferencesBatch: (records: SourceReferenceRecord[]) => Promise<void>;
  onSaveResearchRecordsBatch: (records: ResearchRecord[]) => Promise<void>;
  onSaveReferenceAsset: (asset: ReferenceAssetRecord) => Promise<void>;
  onSaveReferenceAssetsBatch?: (assets: ReferenceAssetRecord[]) => Promise<void>;
  onClose: () => void;
  onCompleted?: (result: BulkImportExecutionResult) => void;
}

type WizardStep = 'input' | 'options' | 'preview' | 'progress' | 'results';

function downloadText(text: string, filename: string, mimeType: string) {
  const blob = new Blob([text], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export const BulkImportModal: React.FC<BulkImportModalProps> = ({
  open,
  defaultDestination,
  sourceReferences,
  researchRecords,
  referenceAssets,
  onReadExistingPersisted,
  onSaveSourceReferencesBatch,
  onSaveResearchRecordsBatch,
  onSaveReferenceAsset,
  onSaveReferenceAssetsBatch,
  onClose,
  onCompleted,
}) => {
  const { language } = useI18n();
  const c = getBulkAndMigrationCopy(language).importWizard;

  const [step, setStep] = useState<WizardStep>('input');
  const [inputs, setInputs] = useState<BulkImportInputFile[]>([]);
  const [destination, setDestination] =
    useState<BulkImportDestination>(defaultDestination);

  useEffect(() => {
    if (open) {
      setDestination(defaultDestination);
    }
  }, [open, defaultDestination]);
  const [duplicatePolicy, setDuplicatePolicy] =
    useState<BulkImportDuplicatePolicy>('skip');
  const [flattenFolders, setFlattenFolders] = useState(false);
  const [defaultFolderName, setDefaultFolderName] = useState('');
  const [defaultCategory, setDefaultCategory] = useState('');
  const [defaultTagsText, setDefaultTagsText] = useState('');

  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [plan, setPlan] = useState<BulkImportPlan | null>(null);
  const [progress, setProgress] = useState<BulkImportProgressSnapshot | null>(null);
  const [result, setResult] = useState<BulkImportExecutionResult | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  const adapter: BulkImportStorageAdapter = useMemo(
    () => ({
      readExisting: async () => {
        if (onReadExistingPersisted) {
          const persisted = await onReadExistingPersisted();
          return {
            sourceReferences: persisted.sourceReferences,
            researchRecords: persisted.researchRecords,
            referenceAssets: persisted.referenceAssets,
          };
        }
        return {
          sourceReferences,
          researchRecords,
          referenceAssets,
        };
      },
      saveSourceReferencesBatch: onSaveSourceReferencesBatch,
      saveResearchRecordsBatch: onSaveResearchRecordsBatch,
      saveReferenceAssetsBatch: async (assets) => {
        if (onSaveReferenceAssetsBatch) {
          await onSaveReferenceAssetsBatch(assets);
          return;
        }
        let savedCount = 0;
        for (const asset of assets) {
          try {
            await onSaveReferenceAsset(asset);
            savedCount += 1;
          } catch (err) {
            const reason = err instanceof Error ? err.message : String(err);
            const wrapped = new Error(
              `Asset "${asset.fileName}" failed after ${savedCount} of ${assets.length} asset(s) saved sequentially (non-atomic fallback): ${reason}`
            );
            if (err && typeof err === 'object' && 'name' in err) {
              wrapped.name = String((err as { name?: unknown }).name || 'Error');
            }
            throw wrapped;
          }
        }
      },
    }),
    [
      sourceReferences,
      researchRecords,
      referenceAssets,
      onReadExistingPersisted,
      onSaveSourceReferencesBatch,
      onSaveResearchRecordsBatch,
      onSaveReferenceAsset,
      onSaveReferenceAssetsBatch,
    ]
  );

  if (!open) return null;

  const appendFiles = (list: FileList | null) => {
    if (!list || list.length === 0) return;
    const next: BulkImportInputFile[] = [];
    for (let i = 0; i < list.length; i++) {
      const f = list[i];
      const rel =
        (f as File & { webkitRelativePath?: string }).webkitRelativePath || undefined;
      next.push({ file: f, relativePath: rel });
    }
    setInputs((prev) => [...prev, ...next]);
    setScanError(null);
  };

  const handleBuildPlan = async () => {
    if (inputs.length === 0) return;
    setScanning(true);
    setScanError(null);
    try {
      const built = await buildBulkImportPlan(
        inputs,
        {
          destination,
          duplicatePolicy,
          flattenFolders,
          defaultFolderName: defaultFolderName.trim() || undefined,
          defaultCategory: defaultCategory.trim() || undefined,
          defaultTags: defaultTagsText
            .split(/[,，;；]/)
            .map((s) => s.trim())
            .filter(Boolean),
        },
        adapter
      );
      setPlan(built);
      setStep('preview');
    } catch (err) {
      setScanError(err instanceof Error ? err.message : String(err));
    } finally {
      setScanning(false);
    }
  };

  const handleExecute = async () => {
    if (!plan) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setStep('progress');
    setProgress({
      total: plan.items.length,
      processed: 0,
      succeeded: 0,
      created: 0,
      updated: 0,
      skipped: 0,
      invalid: 0,
      failed: 0,
      currentLabel: '',
      status: 'importing',
    });
    try {
      const res = await executeBulkImportPlan({
        plan,
        adapter,
        signal: controller.signal,
        onProgress: (snap) => setProgress({ ...snap }),
      });
      setResult(res);
      setStep('results');
      onCompleted?.(res);
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      setScanError(reason);
      setStep('preview');
    } finally {
      abortRef.current = null;
    }
  };

  const handleCancel = () => {
    abortRef.current?.abort();
  };

  const handleResetAndClose = () => {
    if (step === 'progress') {
      handleCancel();
      return;
    }
    setStep('input');
    setInputs([]);
    setPlan(null);
    setProgress(null);
    setResult(null);
    setScanError(null);
    onClose();
  };

  const steps: Array<{ id: WizardStep; label: string }> = [
    { id: 'input', label: c.stepInput },
    { id: 'options', label: c.stepOptions },
    { id: 'preview', label: c.stepPreview },
    { id: 'progress', label: c.stepProgress },
    { id: 'results', label: c.stepResults },
  ];

  const activeStepIdx = steps.findIndex((s) => s.id === step);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={c.title}
    >
      <div className="w-full max-w-3xl max-h-[90vh] flex flex-col rounded-xl bg-[#FAF9F5] dark:bg-[#1C1D1B] border border-[#1E1F1C]/15 dark:border-white/15 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-[#1E1F1C]/10 dark:border-white/10">
          <div className="min-w-0">
            <h3 className="text-base font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] flex items-center gap-2">
              <Upload className="w-4 h-4 text-[#2F5E4E] dark:text-[#78C4A8]" />
              <span>{c.title}</span>
            </h3>
            <p className="text-xs text-[#6E6C66] dark:text-[#9D9A93] mt-0.5">
              {c.subtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={handleResetAndClose}
            className="p-1.5 rounded-md hover:bg-[#EFECE5] dark:hover:bg-[#2A2C29] text-[#6E6C66] cursor-pointer"
            aria-label={c.closeBtn}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Step Indicator */}
        <div className="px-5 py-2.5 bg-[#F3F1EA] dark:bg-[#161715] border-b border-[#1E1F1C]/10 dark:border-white/10 flex flex-wrap gap-2 text-[11px]">
          {steps.map((s, idx) => (
            <span
              key={s.id}
              className={`px-2 py-0.5 rounded font-medium ${
                idx === activeStepIdx
                  ? 'bg-[#2F5E4E] text-white'
                  : idx < activeStepIdx
                    ? 'bg-[#EBF2EF] dark:bg-[#22352E] text-[#2F5E4E] dark:text-[#88C7B0]'
                    : 'text-[#7A7770]'
              }`}
            >
              {idx + 1}. {s.label}
            </span>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4 text-xs">
          {/* Step 1: Input */}
          {step === 'input' && (
            <div className="space-y-4">
              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  appendFiles(e.dataTransfer.files);
                }}
                className="rounded-xl border-2 border-dashed border-[#1E1F1C]/20 dark:border-white/20 bg-white dark:bg-[#232421] px-6 py-8 text-center space-y-3"
              >
                <Upload className="w-7 h-7 mx-auto text-[#4C6473] dark:text-[#8EB6CC]" />
                <p className="text-xs text-[#4A4945] dark:text-[#CFCBC2] max-w-md mx-auto">
                  {c.dropHint}
                </p>
                <div className="flex flex-wrap justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#2F5E4E] hover:bg-[#264D40] text-white font-medium cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>{c.pickFiles}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => folderInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#1E1F1C]/15 dark:border-white/15 bg-white dark:bg-[#2A2C29] hover:bg-[#EFECE5] dark:hover:bg-[#323430] font-medium cursor-pointer"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    <span>{c.pickFolder}</span>
                  </button>
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept=".zip,.json,.csv,.md,.markdown,.txt,.pdf,image/*"
                  className="hidden"
                  onChange={(e) => {
                    appendFiles(e.target.files);
                    e.target.value = '';
                  }}
                />
                <input
                  ref={folderInputRef}
                  type="file"
                  multiple
                  webkitdirectory=""
                  className="hidden"
                  onChange={(e) => {
                    appendFiles(e.target.files);
                    e.target.value = '';
                  }}
                />
              </div>

              {inputs.length > 0 && (
                <div className="rounded-lg border border-[#1E1F1C]/10 dark:border-white/10 bg-white dark:bg-[#232421] p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-[#1E1F1C] dark:text-[#ECEAE4]">
                      {c.selectedFilesCount(inputs.length)}
                    </span>
                    <button
                      type="button"
                      onClick={() => setInputs([])}
                      className="text-[#6E6C66] hover:text-red-600 cursor-pointer"
                    >
                      {c.clearFiles}
                    </button>
                  </div>
                  <ul className="max-h-36 overflow-y-auto divide-y divide-[#1E1F1C]/5 dark:divide-white/5 text-[11px] text-[#5C5B56] dark:text-[#B8B4AC]">
                    {inputs.slice(0, 100).map((item, idx) => (
                      <li key={`${item.file.name}-${idx}`} className="py-1 flex justify-between gap-2">
                        <span className="truncate">{item.relativePath || item.file.name}</span>
                        <span className="shrink-0 tabular-nums opacity-75">
                          {(item.file.size / 1024).toFixed(1)} KB
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {/* Step 2: Options */}
          {step === 'options' && (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <label className="font-medium text-[#1E1F1C] dark:text-[#ECEAE4]">
                  {c.destinationLabel}
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {(
                    [
                      ['source_reference_tracker', c.destTracker],
                      ['research_library', c.destResearch],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setDestination(val)}
                      className={`text-left px-3 py-2.5 rounded-lg border font-medium cursor-pointer ${
                        destination === val
                          ? 'border-[#2F5E4E] bg-[#EBF2EF] dark:bg-[#22352E] text-[#2F5E4E] dark:text-[#88C7B0]'
                          : 'border-[#1E1F1C]/12 dark:border-white/12 bg-white dark:bg-[#232421]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="font-medium text-[#1E1F1C] dark:text-[#ECEAE4]">
                  {c.duplicatePolicyLabel}
                </label>
                <div className="space-y-2">
                  {(
                    [
                      ['skip', c.dupSkip, c.dupSkipHint],
                      ['keep_both', c.dupKeepBoth, c.dupKeepBothHint],
                      ['update_existing', c.dupUpdate, c.dupUpdateHint],
                    ] as const
                  ).map(([val, label, hint]) => (
                    <label
                      key={val}
                      className={`flex items-start gap-2.5 p-2.5 rounded-lg border cursor-pointer ${
                        duplicatePolicy === val
                          ? 'border-[#2F5E4E] bg-[#EBF2EF]/60 dark:bg-[#22352E]/60'
                          : 'border-[#1E1F1C]/10 dark:border-white/10 bg-white dark:bg-[#232421]'
                      }`}
                    >
                      <input
                        type="radio"
                        name="bulk-dup-policy"
                        checked={duplicatePolicy === val}
                        onChange={() => setDuplicatePolicy(val)}
                        className="mt-0.5"
                      />
                      <div>
                        <div className="font-medium text-[#1E1F1C] dark:text-[#ECEAE4]">
                          {label}
                        </div>
                        <div className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93]">
                          {hint}
                        </div>
                      </div>
                    </label>
                  ))}
                </div>
              </div>

              <label className="flex items-start gap-2.5 p-2.5 rounded-lg border border-[#1E1F1C]/10 dark:border-white/10 bg-white dark:bg-[#232421] cursor-pointer">
                <input
                  type="checkbox"
                  checked={flattenFolders}
                  onChange={(e) => setFlattenFolders(e.target.checked)}
                  className="mt-0.5"
                />
                <div>
                  <div className="font-medium text-[#1E1F1C] dark:text-[#ECEAE4]">
                    {c.flattenFoldersLabel}
                  </div>
                  <div className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93]">
                    {c.flattenFoldersHint}
                  </div>
                </div>
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <label className="space-y-1">
                  <span className="text-[11px] font-medium text-[#5C5B56] dark:text-[#B8B4AC]">
                    {c.defaultFolderLabel}
                  </span>
                  <input
                    type="text"
                    value={defaultFolderName}
                    onChange={(e) => setDefaultFolderName(e.target.value)}
                    placeholder="Project Alpha"
                    className="w-full px-2.5 py-1.5 rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/15 dark:border-white/15"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] font-medium text-[#5C5B56] dark:text-[#B8B4AC]">
                    {c.defaultCategoryLabel}
                  </span>
                  <input
                    type="text"
                    value={defaultCategory}
                    onChange={(e) => setDefaultCategory(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/15 dark:border-white/15"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] font-medium text-[#5C5B56] dark:text-[#B8B4AC]">
                    {c.defaultTagsLabel}
                  </span>
                  <input
                    type="text"
                    value={defaultTagsText}
                    onChange={(e) => setDefaultTagsText(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/15 dark:border-white/15"
                  />
                </label>
              </div>

              <div className="rounded-lg bg-[#F0F4F6] dark:bg-[#1E2529] border border-[#4C6473]/20 px-3 py-2 text-[11px] text-[#3E525E] dark:text-[#AFC6D4]">
                {c.permissionPreserveNote}
              </div>

              {scanError && (
                <div className="rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-300/60 px-3 py-2 text-red-700 dark:text-red-300">
                  {scanError}
                </div>
              )}
            </div>
          )}

          {/* Step 3: Preview */}
          {step === 'preview' && plan && (
            <div className="space-y-3">
              {plan.securityViolations.length > 0 && (
                <div className="rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-400/50 p-3 space-y-1 text-red-800 dark:text-red-200">
                  <div className="font-semibold flex items-center gap-1.5">
                    <ShieldAlert className="w-4 h-4 shrink-0" />
                    <span>{c.securityRejectTitle}</span>
                  </div>
                  <ul className="list-disc list-inside text-[11px] space-y-0.5">
                    {plan.securityViolations.map((v, i) => (
                      <li key={i}>{v.message}</li>
                    ))}
                  </ul>
                </div>
              )}

              {plan.nativeBackupDetected && (
                <div className="rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-400/50 p-3 space-y-1 text-amber-900 dark:text-amber-200">
                  <div className="font-semibold flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>{c.nativeBackupNoticeTitle}</span>
                  </div>
                  <p className="text-[11px]">{c.nativeBackupNoticeBody}</p>
                </div>
              )}

              {/* CRITICAL Native Multi-Record Markdown Export Summary */}
              {plan.nativeMarkdownExports.map((md, idx) => (
                <div
                  key={`${md.sourceFileName}-${idx}`}
                  className="rounded-lg bg-[#EBF2EF] dark:bg-[#1E2E28] border border-[#2F5E4E]/30 p-3 space-y-2"
                >
                  <div className="font-semibold text-[#2F5E4E] dark:text-[#88C7B0]">
                    {c.nativeMdBannerTitle}: {md.sourceFileName}
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="rounded bg-white dark:bg-[#232421] p-2">
                      <div className="text-base font-bold tabular-nums">
                        {md.declaredRecordCount ?? '—'}
                      </div>
                      <div className="text-[10.5px] text-[#6E6C66]">{c.nativeMdDeclared}</div>
                    </div>
                    <div className="rounded bg-white dark:bg-[#232421] p-2">
                      <div className="text-base font-bold tabular-nums">
                        {md.parsedRecordCount}
                      </div>
                      <div className="text-[10.5px] text-[#6E6C66]">{c.nativeMdParsed}</div>
                    </div>
                    <div className="rounded bg-white dark:bg-[#232421] p-2">
                      <div className="text-base font-bold tabular-nums text-[#2F5E4E] dark:text-[#88C7B0]">
                        {md.expectedDestinationCount}
                      </div>
                      <div className="text-[10.5px] text-[#6E6C66]">
                        {c.nativeMdExpectedDest}
                      </div>
                    </div>
                  </div>
                  {md.countMismatch && (
                    <div className="text-[11px] font-medium text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      <span>{c.nativeMdMismatch}</span>
                    </div>
                  )}
                </div>
              ))}

              {/* Counts Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                <div className="rounded-lg bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-2.5">
                  <div className="text-lg font-bold tabular-nums">{plan.totalCandidateRecords}</div>
                  <div className="text-[10.5px] text-[#6E6C66]">{c.previewTotalRecords}</div>
                </div>
                <div className="rounded-lg bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-2.5">
                  <div className="text-lg font-bold tabular-nums text-[#2F5E4E] dark:text-[#88C7B0]">
                    {plan.validCount}
                  </div>
                  <div className="text-[10.5px] text-[#6E6C66]">{c.previewValid}</div>
                </div>
                <div className="rounded-lg bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-2.5">
                  <div className="text-lg font-bold tabular-nums text-amber-700 dark:text-amber-300">
                    {plan.duplicateCount}
                  </div>
                  <div className="text-[10.5px] text-[#6E6C66]">{c.previewDuplicates}</div>
                </div>
                <div className="rounded-lg bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-2.5">
                  <div className="text-lg font-bold tabular-nums text-red-600 dark:text-red-400">
                    {plan.invalidCount}
                  </div>
                  <div className="text-[10.5px] text-[#6E6C66]">{c.previewInvalid}</div>
                </div>
              </div>

              {/* Formats & Attachment Status */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-lg bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-3 space-y-1.5">
                  <div className="font-semibold">{c.previewSummaryFormats}</div>
                  {Object.entries(plan.detectedFormats).map(([fmt, cnt]) => (
                    <div key={fmt} className="flex justify-between text-[11px]">
                      <span>{fmt}</span>
                      <span className="tabular-nums font-medium">{cnt}</span>
                    </div>
                  ))}
                </div>
                <div className="rounded-lg bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-3 space-y-1.5">
                  <div className="font-semibold">{c.previewAttachments}</div>
                  <div className="flex justify-between text-[11px]">
                    <span>{c.attMatchedExisting}</span>
                    <span className="tabular-nums">{plan.matchedExistingAttachmentCount}</span>
                  </div>
                  <div className="flex justify-between text-[11px]">
                    <span>{c.attMatchedInBatch}</span>
                    <span className="tabular-nums">{plan.matchedInBatchAttachmentCount}</span>
                  </div>
                  <div className="flex justify-between text-[11px]">
                    <span>{c.attNewBinary}</span>
                    <span className="tabular-nums">{plan.newAttachmentCount}</span>
                  </div>
                  <div className="flex justify-between text-[11px] text-amber-700 dark:text-amber-300">
                    <span>{c.attMissing}</span>
                    <span className="tabular-nums">{plan.missingAttachmentCount}</span>
                  </div>
                </div>
              </div>

              {plan.folderSummary.length > 0 && (
                <div className="rounded-lg bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-3 space-y-1">
                  <div className="font-semibold">{c.previewFolders}</div>
                  <div className="max-h-28 overflow-y-auto space-y-0.5 text-[11px]">
                    {plan.folderSummary.map((fs) => (
                      <div key={fs.folderName} className="flex justify-between gap-2">
                        <span className="truncate">{fs.folderName}</span>
                        <span className="tabular-nums shrink-0">{fs.count}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Step 4: Progress */}
          {step === 'progress' && progress && (
            <div className="py-6 space-y-4 text-center">
              <Loader2 className="w-8 h-8 mx-auto animate-spin text-[#2F5E4E] dark:text-[#78C4A8]" />
              <div className="font-medium text-sm">
                {c.progressStatusImporting(progress.processed, progress.total)}
              </div>
              <div className="w-full h-2.5 rounded-full bg-[#EFECE5] dark:bg-[#2A2C29] overflow-hidden">
                <div
                  className="h-full bg-[#2F5E4E] transition-all"
                  style={{
                    width: `${
                      progress.total > 0
                        ? Math.min(100, Math.round((progress.processed / progress.total) * 100))
                        : 0
                    }%`,
                  }}
                />
              </div>
              <p className="text-[11px] text-[#6E6C66] truncate">{progress.currentLabel}</p>
            </div>
          )}

          {/* Step 5: Results */}
          {step === 'results' && result && (
            <div className="space-y-4">
              <div
                className={`flex items-center gap-2 font-semibold text-sm ${
                  result.status === 'failed'
                    ? 'text-red-700 dark:text-red-300'
                    : result.status === 'partial' || result.failed > 0
                      ? 'text-amber-700 dark:text-amber-300'
                      : 'text-[#2F5E4E] dark:text-[#88C7B0]'
                }`}
              >
                {result.status === 'failed' ||
                result.status === 'partial' ||
                result.failed > 0 ? (
                  <AlertTriangle className="w-5 h-5 shrink-0" />
                ) : (
                  <CheckCircle2 className="w-5 h-5 shrink-0" />
                )}
                <span>
                  {result.status === 'cancelled'
                    ? c.progressStatusCancelled
                    : result.status === 'failed'
                      ? c.progressStatusFailed
                      : result.status === 'partial' || result.failed > 0
                        ? c.progressStatusPartial
                        : c.progressStatusCompleted}
                </span>
              </div>

              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 text-center">
                {[
                  [c.resultSucceeded, result.succeeded, 'text-[#2F5E4E] dark:text-[#88C7B0]'],
                  [c.resultCreated, result.created, ''],
                  [c.resultUpdated, result.updated, ''],
                  [c.resultSkipped, result.skipped, 'text-[#6E6C66]'],
                  [c.resultInvalid, result.invalid, 'text-amber-700 dark:text-amber-300'],
                  [c.resultFailed, result.failed, 'text-red-600 dark:text-red-400'],
                ].map(([label, val, cls]) => (
                  <div
                    key={String(label)}
                    className="rounded-lg bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-2"
                  >
                    <div className={`text-base font-bold tabular-nums ${cls}`}>{val}</div>
                    <div className="text-[10.5px] text-[#6E6C66]">{label}</div>
                  </div>
                ))}
              </div>

              {result.warnings.length > 0 && (
                <div className="rounded-lg bg-amber-50 dark:bg-amber-950/35 border border-amber-300/60 p-3 space-y-1 text-[11px] text-amber-900 dark:text-amber-200">
                  <ul className="list-disc pl-4 space-y-0.5 max-h-24 overflow-y-auto">
                    {result.warnings.slice(0, 20).map((w, i) => (
                      <li key={i}>{w}</li>
                    ))}
                  </ul>
                </div>
              )}

              {result.errors.length > 0 && (
                <div className="rounded-lg bg-white dark:bg-[#232421] border border-red-300/60 p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-red-700 dark:text-red-300">
                      {c.errorListTitle} ({result.errors.length})
                    </span>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          downloadText(
                            formatBulkImportErrorReportCsv(result),
                            'bulk-import-errors.csv',
                            'text/csv;charset=utf-8'
                          )
                        }
                        className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[#1E1F1C]/15 text-[11px] hover:bg-[#EFECE5] cursor-pointer"
                      >
                        <Download className="w-3 h-3" />
                        <span>{c.exportErrorsCsv}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          downloadText(
                            formatBulkImportErrorReportJson(result),
                            'bulk-import-errors.json',
                            'application/json;charset=utf-8'
                          )
                        }
                        className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[#1E1F1C]/15 text-[11px] hover:bg-[#EFECE5] cursor-pointer"
                      >
                        <Download className="w-3 h-3" />
                        <span>{c.exportErrorsJson}</span>
                      </button>
                    </div>
                  </div>
                  <ul className="max-h-36 overflow-y-auto divide-y divide-[#1E1F1C]/5 text-[11px]">
                    {result.errors.slice(0, 100).map((err, i) => (
                      <li key={i} className="py-1">
                        <span className="font-medium">{err.sourceFileName}</span>
                        {err.recordIndex !== undefined ? ` #${err.recordIndex}` : ''}:{' '}
                        <span className="text-red-700 dark:text-red-300">{err.reason}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 bg-[#F3F1EA] dark:bg-[#161715] border-t border-[#1E1F1C]/10 dark:border-white/10 flex items-center justify-between gap-2 text-xs">
          <div>
            {step === 'options' && (
              <button
                type="button"
                onClick={() => setStep('input')}
                className="px-3 py-1.5 rounded-lg border border-[#1E1F1C]/15 hover:bg-[#EFECE5] cursor-pointer"
              >
                {c.backBtn}
              </button>
            )}
            {step === 'preview' && (
              <button
                type="button"
                onClick={() => setStep('options')}
                className="px-3 py-1.5 rounded-lg border border-[#1E1F1C]/15 hover:bg-[#EFECE5] cursor-pointer"
              >
                {c.backBtn}
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            {step === 'input' && (
              <>
                <button
                  type="button"
                  onClick={handleResetAndClose}
                  className="px-3 py-1.5 rounded-lg border border-[#1E1F1C]/15 cursor-pointer"
                >
                  {c.closeBtn}
                </button>
                <button
                  type="button"
                  disabled={inputs.length === 0}
                  onClick={() => setStep('options')}
                  className="px-3.5 py-1.5 rounded-lg bg-[#2F5E4E] hover:bg-[#264D40] text-white font-medium disabled:opacity-40 cursor-pointer"
                >
                  {c.stepOptions} →
                </button>
              </>
            )}

            {step === 'options' && (
              <button
                type="button"
                disabled={scanning || inputs.length === 0}
                onClick={() => void handleBuildPlan()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#2F5E4E] hover:bg-[#264D40] text-white font-medium disabled:opacity-40 cursor-pointer"
              >
                {scanning && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{scanning ? c.scanningPlan : c.buildPreviewBtn}</span>
              </button>
            )}

            {step === 'preview' && plan && (
              <button
                type="button"
                disabled={
                  plan.securityViolations.length > 0 ||
                  (plan.createCount + plan.updateCount === 0 && plan.invalidCount === 0)
                }
                onClick={() => void handleExecute()}
                className="px-3.5 py-1.5 rounded-lg bg-[#2F5E4E] hover:bg-[#264D40] text-white font-medium disabled:opacity-40 cursor-pointer"
              >
                {c.startImportBtn(plan.createCount + plan.updateCount)}
              </button>
            )}

            {step === 'progress' && (
              <button
                type="button"
                onClick={handleCancel}
                className="px-3.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white font-medium cursor-pointer"
              >
                {c.cancelBtn}
              </button>
            )}

            {step === 'results' && (
              <button
                type="button"
                onClick={handleResetAndClose}
                className="px-3.5 py-1.5 rounded-lg bg-[#2F5E4E] hover:bg-[#264D40] text-white font-medium cursor-pointer"
              >
                {c.doneBtn}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
