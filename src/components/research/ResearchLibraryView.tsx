import React, { useEffect, useMemo, useRef, useState } from 'react';
import JSZip from 'jszip';
import {
  AlertTriangle,
  ArrowLeftRight,
  BookOpenCheck,
  Check,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  FileText,
  Globe,
  Lock,
  Plus,
  RotateCcw,
  Search,
  ShieldAlert,
  Sparkles,
  Square,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext';
import { getResearchAndBulkCopy } from '../../i18n/researchAndBulkCopy';
import { getBulkAndMigrationCopy } from '../../i18n/bulkAndMigrationCopy';
import { BulkImportModal } from '../shared/BulkImportModal';
import { WorkspaceMigrationModal } from '../shared/WorkspaceMigrationModal';
import {
  AiConnectionProfile,
  AiFeatureRouting,
  MigrationBatchRecord,
  ReferenceAssetRecord,
  ReferenceCopyrightStatus,
  ReferenceType,
  ReferenceUsagePermission,
  ResearchEvidenceStrength,
  ResearchRecord,
  ResearchSourceOriginKind,
  ResearchVerificationStatus,
  SourceReferenceRecord,
  WorkspaceMode,
} from '../../types/models';
import {
  createBlankResearchRecord,
  createResearchId,
  exportResearchRecordsToCsv,
  exportResearchRecordsToJson,
  exportResearchRecordsToMarkdown,
  parseBatchResearchInput,
} from '../../utils/referenceUtils';
import {
  computeBlobSha256,
  countAssetOwnership,
  createOptionalImageThumbnail,
  extractSafeTextExcerptFromFile,
  getResearchDisplayBlob,
  isSupportedImageFile,
  isSupportedResearchImportFile,
} from '../../services/referenceAssets';
import {
  assessResearchRecordCopyright,
  evaluateResearchRecordReliability,
  WEB_SEARCH_CAPABILITY_STATUS,
} from '../../services/researchAiService';

const PAGE_SIZE = 36;

export interface ResearchLibraryViewProps {
  records: ResearchRecord[];
  referenceAssets: ReferenceAssetRecord[];
  sourceReferences: SourceReferenceRecord[];
  aiRouting: AiFeatureRouting[];
  aiProfiles: AiConnectionProfile[];
  onSaveRecord: (record: ResearchRecord) => Promise<void>;
  onSaveRecordsBatch: (records: ResearchRecord[]) => Promise<void>;
  onSaveSourceReferencesBatch?: (records: SourceReferenceRecord[]) => Promise<void>;
  onDeleteSourceReferencesBatch?: (ids: string[]) => Promise<void>;
  onSaveMigrationBatches?: (batches: MigrationBatchRecord[]) => Promise<void>;
  onCommitMigrationAtomic?: (payload: {
    trackerRecords?: SourceReferenceRecord[];
    researchRecords?: ResearchRecord[];
    deletedTrackerIds?: string[];
    deletedResearchIds?: string[];
    migrationBatches: MigrationBatchRecord[];
  }) => Promise<void>;
  onReadPersistedMigrationState?: () => Promise<{
    sourceReferences: SourceReferenceRecord[];
    researchRecords: ResearchRecord[];
    referenceAssets: ReferenceAssetRecord[];
    migrationBatches: MigrationBatchRecord[];
  }>;
  workspaceMode?: WorkspaceMode;
  migrationBatches?: MigrationBatchRecord[];
  onDeleteRecordsBatch: (ids: string[]) => Promise<void>;
  onSaveReferenceAsset: (asset: ReferenceAssetRecord) => Promise<void>;
  onSaveReferenceAssetsBatch?: (assets: ReferenceAssetRecord[]) => Promise<void>;
  onHasReferenceAsset: (assetId: string) => Promise<boolean>;
  onDeleteReferenceAssetsBatch: (assetIds: string[]) => Promise<void>;
}

const ResearchThumb: React.FC<{ blob?: Blob; alt: string; className?: string }> = ({
  blob,
  alt,
  className,
}) => {
  const isImage = Boolean(blob && blob.type.startsWith('image/'));
  const url = useMemo(() => (blob && isImage ? URL.createObjectURL(blob) : null), [blob, isImage]);
  useEffect(() => {
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [url]);
  if (!url) return null;
  return <img src={url} alt={alt} loading="lazy" decoding="async" className={className} />;
};

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export const ResearchLibraryView: React.FC<ResearchLibraryViewProps> = ({
  records,
  referenceAssets,
  sourceReferences,
  aiRouting,
  aiProfiles,
  onSaveRecord,
  onSaveRecordsBatch,
  onSaveSourceReferencesBatch,
  onDeleteSourceReferencesBatch,
  onSaveMigrationBatches,
  onCommitMigrationAtomic,
  onReadPersistedMigrationState,
  workspaceMode = 'ai',
  migrationBatches = [],
  onDeleteRecordsBatch,
  onSaveReferenceAsset,
  onSaveReferenceAssetsBatch,
  onHasReferenceAsset,
  onDeleteReferenceAssetsBatch,
}) => {
  const { language, t } = useI18n();
  const c = getResearchAndBulkCopy(language).research;
  const bulkAndMigCopy = getBulkAndMigrationCopy(language);
  const bulkWizardCopy = bulkAndMigCopy.importWizard;
  const migrationCopy = bulkAndMigCopy.migration;
  const refCopy = t.references;

  const assetById = useMemo(() => {
    const map = new Map<string, ReferenceAssetRecord>();
    for (const a of referenceAssets) map.set(a.id, a);
    return map;
  }, [referenceAssets]);

  const [activeTab, setActiveTab] = useState<'active' | 'trash'>('active');
  const [searchQuery, setSearchQuery] = useState('');
  const [verificationFilter, setVerificationFilter] = useState<'all' | ResearchVerificationStatus>('all');
  const [evidenceFilter, setEvidenceFilter] = useState<'all' | ResearchEvidenceStrength>('all');
  const [originFilter, setOriginFilter] = useState<'all' | ResearchSourceOriginKind>('all');
  const [folderFilter, setFolderFilter] = useState<string>('all');
  const [currentPage, setCurrentPage] = useState(1);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const [bulkMode, setBulkMode] = useState<'none' | 'tags' | 'category'>('none');
  const [bulkVal, setBulkVal] = useState('');

  // Editor modal
  const [editing, setEditing] = useState<ResearchRecord | null>(null);
  const [tagsDraft, setTagsDraft] = useState('');
  const [runningReliability, setRunningReliability] = useState(false);
  const [runningCopyright, setRunningCopyright] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  // Import modal
  const [showImportModal, setShowImportModal] = useState(false);
  const [showBulkWizard, setShowBulkWizard] = useState(false);
  const [showMigrationModal, setShowMigrationModal] = useState(false);
  const [importPaste, setImportPaste] = useState('');
  const [importBusy, setImportBusy] = useState(false);
  const importFileRef = useRef<HTMLInputElement>(null);

  // Export modal
  const [showExportModal, setShowExportModal] = useState(false);
  const [exportScope, setExportScope] = useState<'all' | 'filtered' | 'selected'>('filtered');
  const [exportFormat, setExportFormat] = useState<'zip' | 'json' | 'csv' | 'md'>('zip');
  const [isExporting, setIsExporting] = useState(false);

  const [notice, setNotice] = useState<string | null>(null);
  const showToast = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(null), 4000);
  };

  const activeRecords = useMemo(() => records.filter((r) => !r.isDeleted), [records]);
  const trashedRecords = useMemo(() => records.filter((r) => Boolean(r.isDeleted)), [records]);
  const tabRecords = activeTab === 'active' ? activeRecords : trashedRecords;

  const folderOptions = useMemo(() => {
    const set = new Set<string>();
    for (const rec of tabRecords) {
      const name = (rec.folderName ?? '').trim();
      if (name) set.add(name);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [tabRecords]);

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tabRecords
      .filter((rec) => {
        if (verificationFilter !== 'all' && rec.verificationStatus !== verificationFilter) return false;
        if (evidenceFilter !== 'all' && rec.evidenceStrength !== evidenceFilter) return false;
        if (originFilter !== 'all' && rec.sourceOriginKind !== originFilter) return false;
        if (folderFilter === '__unfiled__') {
          if ((rec.folderName ?? '').trim() !== '') return false;
        } else if (folderFilter !== 'all') {
          if ((rec.folderName ?? '').trim() !== folderFilter) return false;
        }
        if (!q) return true;
        return (
          rec.title.toLowerCase().includes(q) ||
          rec.authorOrCreator.toLowerCase().includes(q) ||
          rec.sourceName.toLowerCase().includes(q) ||
          rec.sourceUrl.toLowerCase().includes(q) ||
          rec.subject.toLowerCase().includes(q) ||
          rec.regionContext.toLowerCase().includes(q) ||
          rec.periodDescribed.toLowerCase().includes(q) ||
          rec.userNotes.toLowerCase().includes(q) ||
          rec.originalContent.toLowerCase().includes(q) ||
          (rec.folderName ?? '').toLowerCase().includes(q) ||
          rec.tags.some((tg) => tg.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }, [tabRecords, searchQuery, verificationFilter, evidenceFilter, originFilter, folderFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredRecords.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const pagedRecords = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredRecords.slice(start, start + PAGE_SIZE);
  }, [filteredRecords, safePage]);

  useEffect(() => {
    setCurrentPage(1);
    setSelectedIds(new Set());
  }, [activeTab, searchQuery, verificationFilter, evidenceFilter, originFilter, folderFilter]);

  const openEditor = (rec: ResearchRecord) => {
    setAiError(null);
    setTagsDraft(rec.tags.join(', '));
    setEditing({
      ...rec,
      buddyAccess: { ...rec.buddyAccess },
    });
  };

  const parseTags = (raw: string) =>
    Array.from(
      new Set(
        raw
          .split(/[,，;；]/)
          .map((s) => s.trim())
          .filter(Boolean)
      )
    );

  const handleSaveEditor = async () => {
    if (!editing) return;
    const toSave: ResearchRecord = {
      ...editing,
      tags: parseTags(tagsDraft),
      updatedAt: Date.now(),
    };
    setEditing(null);
    await onSaveRecord(toSave);
  };

  const handleRunReliability = async () => {
    if (!editing) return;
    setAiError(null);
    setRunningReliability(true);
    try {
      const res = await evaluateResearchRecordReliability({
        record: { ...editing, tags: parseTags(tagsDraft) },
        routing: aiRouting,
        profiles: aiProfiles,
        language,
      });
      if (!res.ok) {
        setAiError(`${c.aiErrorPrefix} ${res.error}`);
        return;
      }
      // Strictly keep verificationStatus user-controlled — NEVER auto-promote to verified_by_user
      const updated: ResearchRecord = {
        ...editing,
        tags: parseTags(tagsDraft),
        aiEvaluation: res.evaluation,
        updatedAt: Date.now(),
      };
      setEditing(updated);
      await onSaveRecord(updated);
    } catch (err) {
      setAiError(`${c.aiErrorPrefix} ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setRunningReliability(false);
    }
  };

  const handleRunCopyrightAssessment = async () => {
    if (!editing) return;
    setAiError(null);
    setRunningCopyright(true);
    try {
      const res = await assessResearchRecordCopyright({
        record: { ...editing, tags: parseTags(tagsDraft) },
        routing: aiRouting,
        profiles: aiProfiles,
        language,
      });
      if (!res.ok) {
        setAiError(`${c.aiErrorPrefix} ${res.error}`);
        return;
      }
      const updated: ResearchRecord = {
        ...editing,
        tags: parseTags(tagsDraft),
        aiCopyrightAssessment: res.assessment,
        updatedAt: Date.now(),
      };
      setEditing(updated);
      await onSaveRecord(updated);
    } catch (err) {
      setAiError(`${c.aiErrorPrefix} ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setRunningCopyright(false);
    }
  };

  const handleImportFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setImportBusy(true);
    const created: ResearchRecord[] = [];
    try {
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        if (!isSupportedResearchImportFile(file)) continue;
        const hash = await computeBlobSha256(file);
        const assetId = `asset_${hash}`;
        const exists = await onHasReferenceAsset(assetId);
        if (!exists) {
          const thumbInfo = isSupportedImageFile(file)
            ? await createOptionalImageThumbnail(file, 360)
            : {};
          await onSaveReferenceAsset({
            id: assetId,
            hash,
            blob: file,
            thumbnailBlob: thumbInfo.thumbnailBlob,
            mimeType: file.type || 'application/octet-stream',
            fileName: file.name,
            size: file.size,
            width: thumbInfo.width,
            height: thumbInfo.height,
            createdAt: Date.now(),
          });
        }
        const excerpt = await extractSafeTextExcerptFromFile(file, 16000);
        const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
        const sourceType: ReferenceType = isSupportedImageFile(file)
          ? 'image'
          : ext === 'pdf' || ['txt', 'md', 'markdown', 'json', 'csv'].includes(ext)
            ? 'document'
            : 'other';

        created.push(
          createBlankResearchRecord({
            id: createResearchId(i),
            title: file.name.replace(/\.[^.]+$/, ''),
            sourceType,
            sourceOriginKind: 'user_import',
            originalContent: excerpt,
            attachmentFileName: file.name,
            attachmentMimeType: file.type || 'application/octet-stream',
            attachmentSize: file.size,
            assetId,
            contentHash: hash,
            dateAdded: Date.now() + i,
            updatedAt: Date.now() + i,
          })
        );
      }
      if (created.length > 0) {
        await onSaveRecordsBatch(created);
        setShowImportModal(false);
        showToast(c.importDoneToast(created.length));
      }
    } finally {
      setImportBusy(false);
    }
  };

  const handleImportPaste = async () => {
    const parsed = parseBatchResearchInput(importPaste);
    if (parsed.length === 0) return;
    await onSaveRecordsBatch(parsed);
    setImportPaste('');
    setShowImportModal(false);
    showToast(c.importDoneToast(parsed.length));
  };

  const moveRecordsToTrash = async (ids: string[]) => {
    const idSet = new Set(ids);
    const now = Date.now();
    const updated = records
      .filter((r) => idSet.has(r.id))
      .map((r) => ({ ...r, isDeleted: true, deletedAt: now, updatedAt: now }));
    await onSaveRecordsBatch(updated);
    setSelectedIds(new Set());
  };

  const restoreRecords = async (ids: string[]) => {
    const idSet = new Set(ids);
    const now = Date.now();
    const updated = records
      .filter((r) => idSet.has(r.id))
      .map((r) => ({ ...r, isDeleted: false, deletedAt: undefined, updatedAt: now }));
    await onSaveRecordsBatch(updated);
    setSelectedIds(new Set());
  };

  const permanentDeleteRecords = async (ids: string[]) => {
    const idSet = new Set(ids);
    const targets = records.filter((r) => idSet.has(r.id));
    const candidateAssetIds = Array.from(
      new Set(targets.map((r) => r.assetId).filter((x): x is string => Boolean(x)))
    );
    const unshared = candidateAssetIds.filter(
      (assetId) => !countAssetOwnership(assetId, sourceReferences, records, new Set(), idSet).isShared
    );
    await onDeleteRecordsBatch(ids);
    if (unshared.length > 0) await onDeleteReferenceAssetsBatch(unshared);
    setSelectedIds(new Set());
  };

  const handleBulkApply = async () => {
    if (selectedIds.size === 0 || bulkMode === 'none') return;
    const now = Date.now();
    const targets = records.filter((r) => selectedIds.has(r.id));
    let updated: ResearchRecord[] = [];
    if (bulkMode === 'tags') {
      const addTags = parseTags(bulkVal);
      if (addTags.length === 0) return;
      updated = targets.map((r) => ({
        ...r,
        tags: Array.from(new Set([...r.tags, ...addTags])),
        updatedAt: now,
      }));
    } else if (bulkMode === 'category') {
      updated = targets.map((r) => ({ ...r, category: bulkVal.trim(), updatedAt: now }));
    }
    await onSaveRecordsBatch(updated);
    setBulkMode('none');
    setBulkVal('');
  };

  const handleRunExport = async () => {
    const target =
      exportScope === 'all'
        ? activeRecords
        : exportScope === 'selected'
          ? records.filter((r) => selectedIds.has(r.id))
          : filteredRecords;
    if (target.length === 0) return;
    setIsExporting(true);
    const dateStamp = new Date().toISOString().slice(0, 10);
    try {
      if (exportFormat === 'csv') {
        downloadBlob(
          new Blob(['\ufeff' + exportResearchRecordsToCsv(target)], { type: 'text/csv;charset=utf-8' }),
          `research-library-${dateStamp}.csv`
        );
      } else if (exportFormat === 'md') {
        downloadBlob(
          new Blob([exportResearchRecordsToMarkdown(target)], { type: 'text/markdown;charset=utf-8' }),
          `research-library-${dateStamp}.md`
        );
      } else if (exportFormat === 'json') {
        downloadBlob(
          new Blob([exportResearchRecordsToJson(target)], { type: 'application/json;charset=utf-8' }),
          `research-library-${dateStamp}.json`
        );
      } else {
        const zip = new JSZip();
        const assetsFolder = zip.folder('assets');
        const usedAssetIds = new Set<string>();
        const serialized = target.map((rec) => {
          const { attachmentBlob, ...rest } = rec;
          let blobAssetKey: string | undefined;
          const origBlob = getResearchDisplayBlob(
            rec,
            rec.assetId ? assetById.get(rec.assetId) : undefined,
            false
          );
          if (rec.assetId && origBlob && assetsFolder && !usedAssetIds.has(rec.assetId)) {
            usedAssetIds.add(rec.assetId);
            const safeName = (rec.attachmentFileName || `${rec.assetId}.bin`).replace(/[^\w.-]/g, '_');
            blobAssetKey = `assets/${rec.assetId}_${safeName}`;
            assetsFolder.file(`${rec.assetId}_${safeName}`, origBlob);
          } else if (!rec.assetId && attachmentBlob && assetsFolder) {
            const safeName = (rec.attachmentFileName || `${rec.id}.bin`).replace(/[^\w.-]/g, '_');
            blobAssetKey = `assets/res_${rec.id}_${safeName}`;
            assetsFolder.file(`res_${rec.id}_${safeName}`, attachmentBlob);
          }
          return { ...rest, hasBinaryBlob: Boolean(origBlob), blobAssetKey };
        });
        zip.file(
          'backup.json',
          JSON.stringify(
            {
              schemaId: 'messy-inspiration-backup',
              exportVersion: 7,
              exportedAt: new Date().toISOString(),
              appName: 'Messy Inspiration',
              scope: exportScope === 'all' ? 'full' : 'selected',
              categories: ['research_library'],
              canvasItems: [],
              chatThreads: [],
              archiveRecords: [],
              researchRecords: serialized,
              referenceAssets: referenceAssets
                .filter((a) => usedAssetIds.has(a.id))
                .map(({ blob: _b, thumbnailBlob: _tb, ...rest }) => ({
                  ...rest,
                  hasBinaryBlob: true,
                  blobAssetKey: `assets/${rest.id}_${(rest.fileName || `${rest.id}.bin`).replace(/[^\w.-]/g, '_')}`,
                })),
            },
            null,
            2
          )
        );
        const zipBlob = await zip.generateAsync({ type: 'blob' });
        downloadBlob(zipBlob, `research-library-backup-${dateStamp}.zip`);
      }
      setShowExportModal(false);
    } finally {
      setIsExporting(false);
    }
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const verificationBadgeCls = (status: ResearchVerificationStatus) =>
    status === 'verified_by_user'
      ? 'bg-[#EBF2EF] dark:bg-[#22352E] text-[#2F5E4E] dark:text-[#88C7B0]'
      : status === 'disputed'
        ? 'bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300'
        : status === 'needs_review'
          ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-200'
          : 'bg-[#EFECE5] dark:bg-[#2A2C29] text-[#6E6C66] dark:text-[#9D9A93]';

  return (
    <div className="h-full flex flex-col bg-[#F6F5F0] dark:bg-[#161715] overflow-hidden">
      {/* Header */}
      <header className="px-4 sm:px-6 py-4 bg-[#FAF9F5] dark:bg-[#1C1D1B] border-b border-[#1E1F1C]/10 dark:border-white/10 space-y-3 shrink-0">
        <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <BookOpenCheck className="w-5 h-5 text-[#4C6473] dark:text-[#8EB6CC] shrink-0" />
              <h2 className="text-lg font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                {c.title}
              </h2>
              <span className="px-2 py-0.5 rounded text-[10.5px] font-medium bg-[#E8EEF2] dark:bg-[#223038] text-[#4C6473] dark:text-[#8EB6CC]">
                {c.aiBadge}
              </span>
            </div>
            <p className="text-xs text-[#6E6C66] dark:text-[#9D9A93] mt-1">{c.subtitle}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowMigrationModal(true)}
              className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-[#1E1F1C]/15 dark:border-white/15 bg-white dark:bg-[#232421] hover:bg-[#EFECE5] dark:hover:bg-[#2A2C29] cursor-pointer"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              <span>{migrationCopy.openBtn}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowBulkWizard(true)}
              className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-[#4C6473]/35 dark:border-[#8EB6CC]/35 bg-[#E8EEF2] dark:bg-[#223038] text-[#4C6473] dark:text-[#8EB6CC] hover:bg-[#DCE6EC] dark:hover:bg-[#293A44] cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{bulkWizardCopy.openBtn}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowImportModal(true)}
              className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-[#1E1F1C]/15 dark:border-white/15 bg-white dark:bg-[#232421] hover:bg-[#EFECE5] dark:hover:bg-[#2A2C29] cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{c.importBtn}</span>
            </button>
            <button
              type="button"
              disabled={records.length === 0}
              onClick={() => {
                setExportScope(selectedIds.size > 0 ? 'selected' : 'filtered');
                setShowExportModal(true);
              }}
              className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-[#1E1F1C]/15 dark:border-white/15 bg-white dark:bg-[#232421] hover:bg-[#EFECE5] dark:hover:bg-[#2A2C29] disabled:opacity-40 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{c.exportBtn}</span>
            </button>
            <button
              type="button"
              onClick={() => openEditor(createBlankResearchRecord())}
              className="flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg bg-[#4C6473] hover:bg-[#3F5360] text-white cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{c.newRecordBtn}</span>
            </button>
          </div>
        </div>

        {/* Honest Web Search Limitation Notice */}
        {!WEB_SEARCH_CAPABILITY_STATUS.available && (
          <div className="flex items-start gap-2 rounded-lg bg-[#F0F4F6] dark:bg-[#1E2529] border border-[#4C6473]/20 px-3 py-2 text-[11px] text-[#3E525E] dark:text-[#AFC6D4]">
            <ShieldAlert className="w-3.5 h-3.5 mt-0.5 shrink-0" />
            <span>
              <strong>{c.webSearchBannerTitle}:</strong> {c.webSearchBannerBody}
            </span>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="inline-flex rounded-lg bg-[#EFECE5] dark:bg-[#171816] p-0.5 border border-[#1E1F1C]/10 dark:border-white/10">
            <button
              type="button"
              onClick={() => setActiveTab('active')}
              className={`px-3 py-1 rounded-md font-medium cursor-pointer ${
                activeTab === 'active'
                  ? 'bg-white dark:bg-[#2A2C29] text-[#1E1F1C] dark:text-[#ECEAE4] shadow-xs'
                  : 'text-[#6E6C66] dark:text-[#9D9A93]'
              }`}
            >
              {c.tabActive(activeRecords.length)}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('trash')}
              className={`px-3 py-1 rounded-md font-medium cursor-pointer ${
                activeTab === 'trash'
                  ? 'bg-white dark:bg-[#2A2C29] text-[#1E1F1C] dark:text-[#ECEAE4] shadow-xs'
                  : 'text-[#6E6C66] dark:text-[#9D9A93]'
              }`}
            >
              {c.tabTrash(trashedRecords.length)}
            </button>
          </div>
        </div>

        {notice && (
          <div className="rounded-lg bg-[#EBF2EF] dark:bg-[#22352E] border border-[#2F5E4E]/25 px-3 py-2 text-xs text-[#2F5E4E] dark:text-[#88C7B0] flex items-center gap-2">
            <Check className="w-3.5 h-3.5 shrink-0" />
            <span>{notice}</span>
          </div>
        )}
      </header>

      {/* Filters & Bulk Actions */}
      <div className="px-4 sm:px-6 py-3 bg-[#FAF9F5] dark:bg-[#1C1D1B] border-b border-[#1E1F1C]/10 dark:border-white/10 space-y-2 text-xs shrink-0">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-[#7A7770] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={c.searchPlaceholder}
              className="w-full pl-8 pr-3 py-1.5 rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4]"
            />
          </div>

          <select
            value={verificationFilter}
            onChange={(e) => setVerificationFilter(e.target.value as 'all' | ResearchVerificationStatus)}
            className="px-2.5 py-1.5 rounded bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12"
          >
            <option value="all">{c.filterAllVerification}</option>
            {(Object.keys(c.verificationLabels) as ResearchVerificationStatus[]).map((k) => (
              <option key={k} value={k}>{c.verificationLabels[k]}</option>
            ))}
          </select>

          <select
            value={evidenceFilter}
            onChange={(e) => setEvidenceFilter(e.target.value as 'all' | ResearchEvidenceStrength)}
            className="px-2.5 py-1.5 rounded bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12"
          >
            <option value="all">{c.filterAllEvidence}</option>
            {(Object.keys(c.evidenceLabels) as ResearchEvidenceStrength[]).map((k) => (
              <option key={k} value={k}>{c.evidenceLabels[k]}</option>
            ))}
          </select>

          <select
            value={originFilter}
            onChange={(e) => setOriginFilter(e.target.value as 'all' | ResearchSourceOriginKind)}
            className="px-2.5 py-1.5 rounded bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12"
          >
            <option value="all">{c.filterAllOrigin}</option>
            {(Object.keys(c.originLabels) as ResearchSourceOriginKind[]).map((k) => (
              <option key={k} value={k}>{c.originLabels[k]}</option>
            ))}
          </select>

          <select
            value={folderFilter}
            onChange={(e) => setFolderFilter(e.target.value)}
            className="px-2.5 py-1.5 rounded bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 max-w-[260px]"
          >
            <option value="all">{bulkWizardCopy.folderFilterAll}</option>
            <option value="__unfiled__">{bulkWizardCopy.folderFilterUnfiled}</option>
            {folderOptions.map((name) => (
              <option key={name} value={name}>{name}</option>
            ))}
          </select>
        </div>

        {pagedRecords.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 pt-1.5 border-t border-[#1E1F1C]/8 dark:border-white/8">
            <button
              type="button"
              onClick={() => setSelectedIds(new Set(pagedRecords.map((r) => r.id)))}
              className="px-2 py-1 rounded bg-[#EFECE5] dark:bg-[#2A2C29] cursor-pointer"
            >
              {c.selectAllPage}
            </button>
            {selectedIds.size > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => setSelectedIds(new Set())}
                  className="px-2 py-1 text-[#6E6C66] hover:underline cursor-pointer"
                >
                  {c.deselectAll}
                </button>
                <span className="px-2 py-0.5 rounded bg-[#E8EEF2] dark:bg-[#223038] text-[#4C6473] dark:text-[#8EB6CC] font-medium">
                  {c.bulkSelected(selectedIds.size)}
                </span>
                <div className="flex flex-wrap items-center gap-1.5 ml-auto">
                  {activeTab === 'active' ? (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setBulkMode('tags');
                          setBulkVal('');
                        }}
                        className="px-2 py-1 rounded bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 cursor-pointer"
                      >
                        {c.bulkAddTags}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setBulkMode('category');
                          setBulkVal('');
                        }}
                        className="px-2 py-1 rounded bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 cursor-pointer"
                      >
                        {c.bulkChangeCategory}
                      </button>
                      <button
                        type="button"
                        onClick={() => void moveRecordsToTrash(Array.from(selectedIds))}
                        className="px-2.5 py-1 rounded bg-red-700 text-white font-medium cursor-pointer"
                      >
                        {c.bulkDeleteTrash}
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => void restoreRecords(Array.from(selectedIds))}
                        className="px-2.5 py-1 rounded bg-[#2F5E4E] text-white font-medium cursor-pointer"
                      >
                        {c.bulkRestore}
                      </button>
                      <button
                        type="button"
                        onClick={() => void permanentDeleteRecords(Array.from(selectedIds))}
                        className="px-2.5 py-1 rounded bg-red-700 text-white font-medium cursor-pointer"
                      >
                        {c.bulkDeletePerm}
                      </button>
                    </>
                  )}
                </div>
              </>
            )}
          </div>
        )}

        {bulkMode !== 'none' && selectedIds.size > 0 && (
          <div className="flex items-center gap-2 rounded-lg bg-[#EFECE5] dark:bg-[#232421] px-3 py-2">
            <input
              type="text"
              value={bulkVal}
              onChange={(e) => setBulkVal(e.target.value)}
              placeholder={bulkMode === 'tags' ? 'tag1, tag2' : c.fieldCategory}
              className="flex-1 px-2.5 py-1 rounded bg-white dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/12"
            />
            <button
              type="button"
              onClick={() => void handleBulkApply()}
              className="px-3 py-1 rounded bg-[#4C6473] text-white font-medium cursor-pointer"
            >
              {c.saveBtn}
            </button>
            <button
              type="button"
              onClick={() => setBulkMode('none')}
              className="px-2 py-1 text-[#6E6C66] cursor-pointer"
            >
              {c.cancelBtn}
            </button>
          </div>
        )}
      </div>

      {/* Main List */}
      <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6">
        {tabRecords.length === 0 ? (
          <div className="max-w-lg mx-auto mt-10 rounded-xl border border-dashed border-[#1E1F1C]/15 dark:border-white/15 bg-white/60 dark:bg-[#232421]/60 p-8 text-center space-y-3">
            <BookOpenCheck className="w-8 h-8 mx-auto text-[#7A7770]" />
            <h3 className="text-sm font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
              {activeTab === 'trash' ? c.tabTrash(0) : c.emptyTitle}
            </h3>
            <p className="text-xs text-[#6E6C66] dark:text-[#9D9A93] leading-relaxed">
              {activeTab === 'trash' ? c.emptyTrashBody : c.emptyBody}
            </p>
            {activeTab === 'active' && (
              <div className="flex justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => openEditor(createBlankResearchRecord())}
                  className="px-3.5 py-2 text-xs font-medium rounded-lg bg-[#4C6473] text-white cursor-pointer"
                >
                  {c.newRecordBtn}
                </button>
                <button
                  type="button"
                  onClick={() => setShowImportModal(true)}
                  className="px-3.5 py-2 text-xs font-medium rounded-lg bg-[#EFECE5] dark:bg-[#2A2C29] cursor-pointer"
                >
                  {c.importBtn}
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="max-w-6xl mx-auto grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {pagedRecords.map((rec) => {
              const displayBlob = getResearchDisplayBlob(
                rec,
                rec.assetId ? assetById.get(rec.assetId) : undefined,
                true
              );
              const isSelected = selectedIds.has(rec.id);
              return (
                <article
                  key={rec.id}
                  className={`rounded-xl bg-white dark:bg-[#232421] border p-4 flex flex-col gap-2 text-xs ${
                    isSelected
                      ? 'border-[#4C6473] ring-2 ring-[#4C6473]/25'
                      : 'border-[#1E1F1C]/10 dark:border-white/10'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => toggleSelect(rec.id)}
                      className="mt-0.5 text-[#6E6C66] cursor-pointer shrink-0"
                    >
                      {isSelected ? (
                        <CheckSquare className="w-4 h-4 text-[#4C6473]" />
                      ) : (
                        <Square className="w-4 h-4" />
                      )}
                    </button>
                    <h3
                      onClick={() => openEditor(rec)}
                      className="flex-1 text-sm font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] break-words cursor-pointer hover:underline"
                    >
                      {rec.title || rec.attachmentFileName || rec.sourceUrl || rec.id}
                    </h3>
                    {rec.buddyAccess?.allowRecord ? (
                      <span className="px-1.5 py-0.5 rounded text-[10px] bg-[#E8EEF2] dark:bg-[#223038] text-[#4C6473] dark:text-[#8EB6CC] shrink-0">
                        {c.buddySharedBadge}
                      </span>
                    ) : (
                      <span title={c.buddyPrivateBadge} className="text-[#8A8780] shrink-0">
                        <Lock className="w-3.5 h-3.5" />
                      </span>
                    )}
                  </div>

                  {displayBlob && displayBlob.type.startsWith('image/') && (
                    <div className="h-32 rounded-lg overflow-hidden bg-[#EFECE5] dark:bg-[#171816]">
                      <ResearchThumb
                        blob={displayBlob}
                        alt={rec.title || rec.attachmentFileName || 'research'}
                        className="w-full h-full object-cover"
                      />
                    </div>
                  )}

                  {rec.attachmentFileName && !displayBlob?.type.startsWith('image/') && (
                    <div className="inline-flex items-center gap-1.5 text-[11px] text-[#5D5B55] dark:text-[#A8A49B]">
                      <FileText className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{rec.attachmentFileName}</span>
                    </div>
                  )}

                  <div className="flex flex-wrap gap-1">
                    <span className={`px-2 py-0.5 rounded text-[10.5px] font-medium ${verificationBadgeCls(rec.verificationStatus)}`}>
                      {c.verificationLabels[rec.verificationStatus]}
                    </span>
                    <span className="px-2 py-0.5 rounded text-[10.5px] bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/10 dark:border-white/10">
                      {c.evidenceLabels[rec.evidenceStrength]}
                    </span>
                    {rec.aiEvaluation && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10.5px] bg-[#E8EEF2] dark:bg-[#223038] text-[#4C6473] dark:text-[#8EB6CC]">
                        <Sparkles className="w-3 h-3" />
                        AI
                      </span>
                    )}
                  </div>

                  {rec.sourceUrl && (
                    <div className="flex items-center gap-1 text-[11px] min-w-0">
                      <Globe className="w-3 h-3 shrink-0 text-[#6E6C66]" />
                      <a
                        href={rec.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="truncate text-[#4C6473] dark:text-[#8EB6CC] hover:underline"
                      >
                        {rec.sourceUrl}
                      </a>
                      <ExternalLink className="w-3 h-3 shrink-0 text-[#6E6C66]" />
                    </div>
                  )}

                  {(rec.userNotes || rec.originalContent) && (
                    <p className="text-[11.5px] text-[#4F4D47] dark:text-[#C2BEB5] line-clamp-2">
                      {rec.userNotes || rec.originalContent}
                    </p>
                  )}

                  {rec.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {rec.tags.map((tg) => (
                        <span key={tg} className="text-[10.5px] text-[#6E6C66] dark:text-[#9D9A93]">
                          #{tg}
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="mt-auto pt-2 border-t border-[#1E1F1C]/8 dark:border-white/8 flex items-center gap-1.5">
                    {activeTab === 'active' ? (
                      <>
                        <button
                          type="button"
                          onClick={() => openEditor(rec)}
                          className="px-2.5 py-1 rounded bg-[#EFECE5] dark:bg-[#2A2C29] cursor-pointer"
                        >
                          {refCopy.editBtn}
                        </button>
                        <button
                          type="button"
                          onClick={() => void moveRecordsToTrash([rec.id])}
                          className="p-1 text-[#7A7770] hover:text-red-700 cursor-pointer ml-auto"
                          aria-label={c.deleteToTrashBtn}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => void restoreRecords([rec.id])}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#2F5E4E] text-white cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>{c.restoreBtn}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void permanentDeleteRecords([rec.id])}
                          className="px-2.5 py-1 rounded bg-red-700 text-white cursor-pointer ml-auto"
                        >
                          {c.deletePermanentBtn}
                        </button>
                      </>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {filteredRecords.length > PAGE_SIZE && (
          <div className="mt-6 flex items-center justify-center gap-3 text-xs">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>{c.pagePrev}</span>
            </button>
            <span className="text-[#6E6C66] font-tabular">
              {c.pageInfo(safePage, totalPages, filteredRecords.length)}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 disabled:opacity-40 cursor-pointer"
            >
              <span>{c.pageNext}</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Editor Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-3 sm:p-4">
          <div className="w-full max-w-4xl max-h-[92vh] overflow-y-auto rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 p-5 space-y-5 shadow-xl text-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                {records.some((x) => x.id === editing.id) ? c.editorEditTitle : c.editorNewTitle}
              </h3>
              <button type="button" onClick={() => setEditing(null)} className="p-1 text-[#6E6C66] cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Section 1: Identity */}
            <section className="space-y-3">
              <h4 className="font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">{c.sectionIdentity}</h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                <input
                  type="text"
                  value={editing.title}
                  onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                  placeholder={c.fieldTitle}
                  className="px-2.5 py-1.5 rounded bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/12"
                />
                <input
                  type="text"
                  value={editing.sourceUrl}
                  onChange={(e) => setEditing({ ...editing, sourceUrl: e.target.value })}
                  placeholder={c.fieldSourceUrl}
                  className="px-2.5 py-1.5 rounded bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/12"
                />
                <input
                  type="text"
                  value={editing.sourceName}
                  onChange={(e) => setEditing({ ...editing, sourceName: e.target.value })}
                  placeholder={c.fieldSourceName}
                  className="px-2.5 py-1.5 rounded bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/12"
                />
                <input
                  type="text"
                  value={editing.authorOrCreator}
                  onChange={(e) => setEditing({ ...editing, authorOrCreator: e.target.value })}
                  placeholder={c.fieldAuthor}
                  className="px-2.5 py-1.5 rounded bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/12"
                />
                <input
                  type="text"
                  value={editing.publicationDate}
                  onChange={(e) => setEditing({ ...editing, publicationDate: e.target.value })}
                  placeholder={c.fieldPublicationDate}
                  className="px-2.5 py-1.5 rounded bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/12"
                />
                <input
                  type="text"
                  value={editing.periodDescribed}
                  onChange={(e) => setEditing({ ...editing, periodDescribed: e.target.value })}
                  placeholder={c.fieldPeriodDescribed}
                  className="px-2.5 py-1.5 rounded bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/12"
                />
                <input
                  type="text"
                  value={editing.regionContext}
                  onChange={(e) => setEditing({ ...editing, regionContext: e.target.value })}
                  placeholder={c.fieldRegionContext}
                  className="px-2.5 py-1.5 rounded bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/12"
                />
                <input
                  type="text"
                  value={editing.subject}
                  onChange={(e) => setEditing({ ...editing, subject: e.target.value })}
                  placeholder={c.fieldSubject}
                  className="px-2.5 py-1.5 rounded bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/12"
                />
                <input
                  type="text"
                  value={editing.category}
                  onChange={(e) => setEditing({ ...editing, category: e.target.value })}
                  placeholder={c.fieldCategory}
                  className="px-2.5 py-1.5 rounded bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/12"
                />
                <input
                  type="text"
                  value={editing.folderName ?? ''}
                  onChange={(e) => setEditing({ ...editing, folderName: e.target.value })}
                  placeholder={c.fieldFolder}
                  className="px-2.5 py-1.5 rounded bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/12"
                />
                <input
                  type="text"
                  value={tagsDraft}
                  onChange={(e) => setTagsDraft(e.target.value)}
                  placeholder={c.fieldTags}
                  className="px-2.5 py-1.5 rounded bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/12 sm:col-span-2"
                />
                <select
                  value={editing.sourceType}
                  onChange={(e) => setEditing({ ...editing, sourceType: e.target.value as ReferenceType })}
                  className="px-2.5 py-1.5 rounded bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/12"
                >
                  {(Object.keys(refCopy.refTypes) as ReferenceType[]).map((k) => (
                    <option key={k} value={k}>{refCopy.refTypes[k]}</option>
                  ))}
                </select>
                <select
                  value={editing.verificationStatus}
                  onChange={(e) =>
                    setEditing({ ...editing, verificationStatus: e.target.value as ResearchVerificationStatus })
                  }
                  className="px-2.5 py-1.5 rounded bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/12"
                >
                  {(Object.keys(c.verificationLabels) as ResearchVerificationStatus[]).map((k) => (
                    <option key={k} value={k}>{c.verificationLabels[k]}</option>
                  ))}
                </select>
                <select
                  value={editing.evidenceStrength}
                  onChange={(e) =>
                    setEditing({ ...editing, evidenceStrength: e.target.value as ResearchEvidenceStrength })
                  }
                  className="px-2.5 py-1.5 rounded bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/12"
                >
                  {(Object.keys(c.evidenceLabels) as ResearchEvidenceStrength[]).map((k) => (
                    <option key={k} value={k}>{c.evidenceLabels[k]}</option>
                  ))}
                </select>
              </div>
            </section>

            {/* Section 2: Original Content & Notes */}
            <section className="space-y-2.5">
              <h4 className="font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">{c.sectionContent}</h4>
              <div>
                <label className="block text-[11px] text-[#6E6C66] mb-1">
                  {c.fieldOriginalContent} <span className="italic">({c.fieldOriginalContentHint})</span>
                </label>
                <textarea
                  rows={4}
                  value={editing.originalContent}
                  onChange={(e) => setEditing({ ...editing, originalContent: e.target.value })}
                  className="w-full px-2.5 py-2 rounded bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/12"
                />
              </div>
              <div>
                <label className="block text-[11px] text-[#6E6C66] mb-1">{c.fieldUserNotes}</label>
                <textarea
                  rows={3}
                  value={editing.userNotes}
                  onChange={(e) => setEditing({ ...editing, userNotes: e.target.value })}
                  className="w-full px-2.5 py-2 rounded bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/12"
                />
              </div>
            </section>

            {/* Section 3: Rights */}
            <section className="rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/10 dark:border-white/10 p-3.5 space-y-2.5">
              <h4 className="font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">{c.sectionRights}</h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <select
                  value={editing.copyrightStatus}
                  onChange={(e) =>
                    setEditing({ ...editing, copyrightStatus: e.target.value as ReferenceCopyrightStatus })
                  }
                  className="px-2.5 py-1.5 rounded bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12"
                >
                  {(Object.keys(refCopy.copyrightStatuses) as ReferenceCopyrightStatus[]).map((k) => (
                    <option key={k} value={k}>{refCopy.copyrightStatuses[k]}</option>
                  ))}
                </select>
                <select
                  value={editing.usagePermission}
                  onChange={(e) =>
                    setEditing({ ...editing, usagePermission: e.target.value as ReferenceUsagePermission })
                  }
                  className="px-2.5 py-1.5 rounded bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12"
                >
                  {(Object.keys(refCopy.usagePermissions) as ReferenceUsagePermission[]).map((k) => (
                    <option key={k} value={k}>{refCopy.usagePermissions[k]}</option>
                  ))}
                </select>
                <input
                  type="text"
                  value={editing.licenseDetails}
                  onChange={(e) => setEditing({ ...editing, licenseDetails: e.target.value })}
                  placeholder={c.fieldLicenseDetails}
                  className="px-2.5 py-1.5 rounded bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12"
                />
                <input
                  type="text"
                  value={editing.attributionText}
                  onChange={(e) => setEditing({ ...editing, attributionText: e.target.value })}
                  placeholder={c.fieldAttribution}
                  className="px-2.5 py-1.5 rounded bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12"
                />
              </div>
            </section>

            {/* Section 4: AI Evaluations (Strictly Separate) */}
            <section className="rounded-lg bg-[#F0F4F6] dark:bg-[#1E2529] border border-[#4C6473]/20 p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-[#4C6473] dark:text-[#8EB6CC]" />
                  <span>{c.sectionAiReview}</span>
                </h4>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={runningReliability}
                    onClick={() => void handleRunReliability()}
                    className="px-3 py-1 rounded bg-[#4C6473] hover:bg-[#3F5360] text-white font-medium disabled:opacity-50 cursor-pointer"
                  >
                    {runningReliability ? c.evaluatingLabel : c.evaluateReliabilityBtn}
                  </button>
                  <button
                    type="button"
                    disabled={runningCopyright}
                    onClick={() => void handleRunCopyrightAssessment()}
                    className="px-3 py-1 rounded bg-white dark:bg-[#232421] border border-[#4C6473]/30 text-[#1E1F1C] dark:text-[#ECEAE4] disabled:opacity-50 cursor-pointer"
                  >
                    {runningCopyright ? c.evaluatingLabel : c.assessCopyrightBtn}
                  </button>
                </div>
              </div>

              <p className="text-[11px] text-[#3E525E] dark:text-[#AFC6D4]">{c.aiNotVerifiedNotice}</p>

              {aiError && (
                <div className="rounded bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 p-2 text-[11px] text-red-700 dark:text-red-300 flex items-start gap-2">
                  <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                  <span>{aiError}</span>
                </div>
              )}

              {editing.aiEvaluation && (
                <div className="rounded bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-3 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold">{c.aiEvaluationHeading}</span>
                    <span className="px-2 py-0.5 rounded bg-[#E8EEF2] dark:bg-[#223038] text-[#4C6473] dark:text-[#8EB6CC] text-[10.5px]">
                      {c.evidenceLabels[editing.aiEvaluation.reliabilityLabel]}
                    </span>
                  </div>
                  <p>{editing.aiEvaluation.summary}</p>
                  {editing.aiEvaluation.credibilityNotes && (
                    <p className="text-[#5D5B55] dark:text-[#A8A49B]">{editing.aiEvaluation.credibilityNotes}</p>
                  )}
                  {editing.aiEvaluation.verifiedFacts?.length ? (
                    <div><strong>{c.aiFactsLabel}:</strong> {editing.aiEvaluation.verifiedFacts.join('; ')}</div>
                  ) : null}
                  {editing.aiEvaluation.aiInterpretations?.length ? (
                    <div><strong>{c.aiInterpretationsLabel}:</strong> {editing.aiEvaluation.aiInterpretations.join('; ')}</div>
                  ) : null}
                  {editing.aiEvaluation.unknowns?.length ? (
                    <div><strong>{c.aiUnknownsLabel}:</strong> {editing.aiEvaluation.unknowns.join('; ')}</div>
                  ) : null}
                  {editing.aiEvaluation.conflictsOrCaveats && (
                    <div><strong>{c.aiCaveatsLabel}:</strong> {editing.aiEvaluation.conflictsOrCaveats}</div>
                  )}
                  <div className="text-[10.5px] text-[#7A7770]">
                    {c.aiModelMeta(
                      editing.aiEvaluation.modelLabel,
                      new Date(editing.aiEvaluation.evaluatedAt).toLocaleString()
                    )}
                  </div>
                </div>
              )}

              {editing.aiCopyrightAssessment && (
                <div className="rounded bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-3 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold">{c.aiCopyrightHeading}</span>
                    <span className="px-2 py-0.5 rounded bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-200 text-[10.5px]">
                      {c.copyrightEvalLabels[editing.aiCopyrightAssessment.label]}
                    </span>
                  </div>
                  <p>{editing.aiCopyrightAssessment.summary}</p>
                  <p className="text-[10.5px] text-[#8C6D3F] dark:text-[#D5B57B]">{c.aiNotLegalAdviceNotice}</p>
                  <div className="text-[10.5px] text-[#7A7770]">
                    {c.aiModelMeta(
                      editing.aiCopyrightAssessment.modelLabel,
                      new Date(editing.aiCopyrightAssessment.evaluatedAt).toLocaleString()
                    )}
                  </div>
                </div>
              )}
            </section>

            {/* Section 5: Granular Chat with Buddies Opt-In Permissions */}
            <section className="rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/10 dark:border-white/10 p-3.5 space-y-2">
              <h4 className="font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">{c.sectionBuddyAccess}</h4>
              <p className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93]">{c.buddyAccessHint}</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {(
                  [
                    ['allowRecord', c.buddyAllowRecord],
                    ['allowDocuments', c.buddyAllowDocuments],
                    ['allowImages', c.buddyAllowImages],
                    ['allowNotes', c.buddyAllowNotes],
                    ['allowAiEvaluations', c.buddyAllowAiEvaluations],
                  ] as const
                ).map(([flag, label]) => (
                  <label key={flag} className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(editing.buddyAccess[flag])}
                      onChange={(e) =>
                        setEditing({
                          ...editing,
                          buddyAccess: {
                            ...editing.buddyAccess,
                            [flag]: e.target.checked,
                          },
                        })
                      }
                      className="accent-[#4C6473]"
                    />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
            </section>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="px-3.5 py-1.5 rounded-md bg-[#EFECE5] dark:bg-[#2A2C29] cursor-pointer"
              >
                {c.cancelBtn}
              </button>
              <button
                type="button"
                onClick={() => void handleSaveEditor()}
                className="px-4 py-1.5 rounded-md bg-[#4C6473] hover:bg-[#3F5360] text-white font-medium cursor-pointer"
              >
                {c.saveBtn}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Import Modal */}
      {showImportModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-xl rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 p-5 space-y-4 shadow-xl text-xs">
            <input
              ref={importFileRef}
              type="file"
              accept="image/*,.pdf,.txt,.md,.markdown,.json,.csv"
              multiple
              className="hidden"
              onChange={(e) => {
                void handleImportFiles(e.target.files);
                e.target.value = '';
              }}
            />
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold">{c.importModalTitle}</h3>
              <button type="button" onClick={() => setShowImportModal(false)} className="p-1 text-[#6E6C66] cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-1.5">
              <div className="font-medium">{c.importFilesLabel}</div>
              <p className="text-[11px] text-[#6E6C66]">{c.importFilesHint}</p>
              <button
                type="button"
                disabled={importBusy}
                onClick={() => importFileRef.current?.click()}
                className="px-3 py-2 rounded-lg border border-dashed border-[#4C6473]/50 bg-[#F0F4F6] dark:bg-[#1E2529] w-full text-center font-medium cursor-pointer"
              >
                {importBusy ? '...' : c.importFilesLabel}
              </button>
            </div>
            <div className="space-y-1.5">
              <div className="font-medium">{c.importPasteLabel}</div>
              <textarea
                rows={6}
                value={importPaste}
                onChange={(e) => setImportPaste(e.target.value)}
                placeholder={c.importPastePlaceholder}
                className="w-full px-3 py-2 rounded bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/12 font-mono text-[11.5px]"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowImportModal(false)}
                className="px-3.5 py-1.5 rounded-md bg-[#EFECE5] dark:bg-[#2A2C29] cursor-pointer"
              >
                {c.cancelBtn}
              </button>
              <button
                type="button"
                disabled={!importPaste.trim()}
                onClick={() => void handleImportPaste()}
                className="px-4 py-1.5 rounded-md bg-[#4C6473] text-white font-medium disabled:opacity-45 cursor-pointer"
              >
                {c.importActionBtn}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Export Modal */}
      {showExportModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 p-5 space-y-4 shadow-xl text-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold">{c.exportModalTitle}</h3>
              <button type="button" onClick={() => setShowExportModal(false)} className="p-1 text-[#6E6C66] cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-[11px] text-[#6E6C66]">{c.exportNote}</p>
            <div className="space-y-1.5">
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="radio" checked={exportScope === 'all'} onChange={() => setExportScope('all')} className="accent-[#4C6473]" />
                <span>{c.exportScopeAll(activeRecords.length)}</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="radio" checked={exportScope === 'filtered'} onChange={() => setExportScope('filtered')} className="accent-[#4C6473]" />
                <span>{c.exportScopeFiltered(filteredRecords.length)}</span>
              </label>
              {selectedIds.size > 0 && (
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="radio" checked={exportScope === 'selected'} onChange={() => setExportScope('selected')} className="accent-[#4C6473]" />
                  <span>{c.exportScopeSelected(selectedIds.size)}</span>
                </label>
              )}
            </div>
            <div className="space-y-1.5">
              {(
                [
                  ['zip', c.exportFormatZip],
                  ['json', c.exportFormatJson],
                  ['csv', c.exportFormatCsv],
                  ['md', c.exportFormatMd],
                ] as const
              ).map(([fmt, label]) => (
                <label key={fmt} className="flex items-center gap-2 cursor-pointer">
                  <input type="radio" checked={exportFormat === fmt} onChange={() => setExportFormat(fmt)} className="accent-[#4C6473]" />
                  <span>{label}</span>
                </label>
              ))}
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowExportModal(false)} className="px-3.5 py-1.5 rounded-md bg-[#EFECE5] dark:bg-[#2A2C29] cursor-pointer">
                {c.cancelBtn}
              </button>
              <button
                type="button"
                disabled={isExporting}
                onClick={() => void handleRunExport()}
                className="px-4 py-1.5 rounded-md bg-[#4C6473] text-white font-medium disabled:opacity-45 cursor-pointer"
              >
                {isExporting ? '...' : c.exportStartBtn}
              </button>
            </div>
          </div>
        </div>
      )}

      {showBulkWizard && (
        <BulkImportModal
          open={showBulkWizard}
          defaultDestination="research_library"
          sourceReferences={sourceReferences}
          researchRecords={records}
          referenceAssets={referenceAssets}
          onReadExistingPersisted={onReadPersistedMigrationState}
          onSaveSourceReferencesBatch={async (items) => {
            if (!onSaveSourceReferencesBatch) {
              throw new Error('Source & Reference Tracker save handler is not connected.');
            }
            await onSaveSourceReferencesBatch(items);
          }}
          onSaveResearchRecordsBatch={onSaveRecordsBatch}
          onSaveReferenceAsset={onSaveReferenceAsset}
          onSaveReferenceAssetsBatch={onSaveReferenceAssetsBatch}
          onClose={() => setShowBulkWizard(false)}
        />
      )}

      {showMigrationModal && (
        <WorkspaceMigrationModal
          open={showMigrationModal}
          defaultDirection="research_to_tracker"
          workspaceMode={workspaceMode}
          sourceReferences={sourceReferences}
          researchRecords={records}
          referenceAssets={referenceAssets}
          selectedSourceIds={Array.from(selectedIds)}
          filteredSourceIds={filteredRecords.map((item) => item.id)}
          migrationBatches={migrationBatches}
          onSaveSourceReferencesBatch={async (items) => {
            if (!onSaveSourceReferencesBatch) {
              throw new Error('Source & Reference Tracker save handler is not connected.');
            }
            await onSaveSourceReferencesBatch(items);
          }}
          onDeleteSourceReferencesBatch={async (ids) => {
            if (!onDeleteSourceReferencesBatch) {
              throw new Error('Source & Reference Tracker delete handler is not connected.');
            }
            await onDeleteSourceReferencesBatch(ids);
          }}
          onSaveResearchRecordsBatch={onSaveRecordsBatch}
          onDeleteResearchRecordsBatch={onDeleteRecordsBatch}
          onSaveMigrationBatches={async (batches) => {
            if (!onSaveMigrationBatches) {
              throw new Error('Migration history save handler is not connected.');
            }
            await onSaveMigrationBatches(batches);
          }}
          onCommitMigrationAtomic={onCommitMigrationAtomic}
          onReadPersistedMigrationState={onReadPersistedMigrationState}
          onClose={() => setShowMigrationModal(false)}
        />
      )}
    </div>
  );
};
