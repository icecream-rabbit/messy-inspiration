import React, { useEffect, useMemo, useRef, useState } from 'react';
import JSZip from 'jszip';
import {
  AlertTriangle,
  ArrowLeftRight,
  Bookmark,
  Check,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  Folder,
  Globe,
  ImagePlus,
  LayoutGrid,
  List,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  Square,
  Tag,
  Trash2,
  Upload,
  WifiOff,
  X,
} from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext';
import { getResearchAndBulkCopy } from '../../i18n/researchAndBulkCopy';
import { getBulkAndMigrationCopy } from '../../i18n/bulkAndMigrationCopy';
import { BulkImportModal } from '../shared/BulkImportModal';
import { WorkspaceMigrationModal } from '../shared/WorkspaceMigrationModal';
import {
  CanvasItem,
  CreativeCanvasDoc,
  MigrationBatchRecord,
  ReferenceAssetRecord,
  ReferenceAttributionRequirement,
  ReferenceCommercialUse,
  ReferenceCopyrightStatus,
  ReferenceLinkStatus,
  ReferenceType,
  ReferenceUsagePermission,
  ResearchRecord,
  SourceReferenceRecord,
  StorageHealthInfo,
  WorkspaceMode,
} from '../../types/models';
import {
  checkSourceUrlAvailability,
  createBlankReferenceRecord,
  exportReferencesToCsv,
  exportReferencesToJson,
  exportReferencesToMarkdown,
  parseBatchReferenceInput,
} from '../../utils/referenceUtils';
import {
  BulkImportProgress,
  computeBlobSha256,
  countAssetOwnership,
  getReferenceDisplayBlob,
  isSupportedImageFile,
  PendingBulkImageItem,
  runBulkImageImportQueue,
} from '../../services/referenceAssets';
import { formatRelativeOrDate } from '../../utils/formatters';

const PAGE_SIZE = 48;

export interface SourceReferenceTrackerViewProps {
  references: SourceReferenceRecord[];
  referenceAssets?: ReferenceAssetRecord[];
  researchRecords?: ResearchRecord[];
  storageHealth?: StorageHealthInfo | null;
  canvasItems: CanvasItem[];
  creativeCanvases: CreativeCanvasDoc[];
  isOnline: boolean;
  onSaveReference: (record: SourceReferenceRecord) => Promise<void>;
  onSaveReferencesBatch?: (records: SourceReferenceRecord[]) => Promise<void>;
  onSaveResearchRecordsBatch?: (records: ResearchRecord[]) => Promise<void>;
  onDeleteResearchRecordsBatch?: (ids: string[]) => Promise<void>;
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
  onDeleteReference: (id: string) => Promise<void>;
  onDeleteReferencesBatch?: (ids: string[]) => Promise<void>;
  onSaveReferenceAsset?: (asset: ReferenceAssetRecord) => Promise<void>;
  onSaveReferenceAssetsBatch?: (assets: ReferenceAssetRecord[]) => Promise<void>;
  onHasReferenceAsset?: (assetId: string) => Promise<boolean>;
  onDeleteReferenceAssetsBatch?: (assetIds: string[]) => Promise<void>;
  onJumpToMessyItem: (itemId: string) => void;
  onJumpToCreativeCanvas: (canvasId: string) => void;
}

const RefImagePreview: React.FC<{
  blob?: Blob;
  alt: string;
  className?: string;
}> = ({ blob, alt, className }) => {
  const url = useMemo(() => (blob ? URL.createObjectURL(blob) : null), [blob]);
  useEffect(() => {
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [url]);

  if (!url) return null;
  return <img src={url} alt={alt} loading="lazy" decoding="async" className={className} />;
};

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export const SourceReferenceTrackerView: React.FC<
  SourceReferenceTrackerViewProps
> = ({
  references,
  referenceAssets = [],
  researchRecords = [],
  storageHealth = null,
  canvasItems,
  creativeCanvases,
  isOnline,
  onSaveReference,
  onSaveReferencesBatch,
  onSaveResearchRecordsBatch,
  onDeleteResearchRecordsBatch,
  onSaveMigrationBatches,
  onCommitMigrationAtomic,
  onReadPersistedMigrationState,
  workspaceMode = 'anti_ai',
  migrationBatches = [],
  onDeleteReference,
  onDeleteReferencesBatch,
  onSaveReferenceAsset,
  onSaveReferenceAssetsBatch,
  onHasReferenceAsset,
  onDeleteReferenceAssetsBatch,
  onJumpToMessyItem,
  onJumpToCreativeCanvas,
}) => {
  const { language, t } = useI18n();
  const r = t.references;
  const b = getResearchAndBulkCopy(language).bulk;
  const bulkAndMigCopy = getBulkAndMigrationCopy(language);
  const bulkWizardCopy = bulkAndMigCopy.importWizard;
  const migrationCopy = bulkAndMigCopy.migration;

  const assetById = useMemo(() => {
    const map = new Map<string, ReferenceAssetRecord>();
    for (const a of referenceAssets) map.set(a.id, a);
    return map;
  }, [referenceAssets]);

  const [activeTab, setActiveTab] = useState<'active' | 'trash'>('active');
  const [viewMode, setViewMode] = useState<'gallery' | 'list'>('gallery');
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [folderFilter, setFolderFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState<'all' | ReferenceType>('all');
  const [copyrightFilter, setCopyrightFilter] = useState<
    'all' | ReferenceCopyrightStatus
  >('all');
  const [permissionFilter, setPermissionFilter] = useState<
    'all' | ReferenceUsagePermission
  >('all');
  const [tagFilter, setTagFilter] = useState('all');
  const [sortBy, setSortBy] = useState<
    'dateDesc' | 'dateAsc' | 'titleAsc' | 'pubDateDesc'
  >('dateDesc');
  const [currentPage, setCurrentPage] = useState(1);

  // Selection state
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [selectionScope, setSelectionScope] = useState<'custom' | 'page' | 'all_matching'>('custom');

  // Bulk organization controls
  const [bulkOpMode, setBulkOpMode] = useState<
    'none' | 'add_tags' | 'remove_tags' | 'category' | 'folder'
  >('none');
  const [bulkOpValue, setBulkOpValue] = useState('');
  const [showClearMetaModal, setShowClearMetaModal] = useState(false);
  const [clearMetaFields, setClearMetaFields] = useState({
    tags: true,
    category: false,
    folderName: false,
    notes: false,
  });

  // Safe Delete modal
  const [pendingDeleteIds, setPendingDeleteIds] = useState<string[] | null>(null);
  const [deleteMode, setDeleteMode] = useState<'trash' | 'keep_file' | 'permanent'>('trash');
  const [showEmptyTrashConfirm, setShowEmptyTrashConfirm] = useState(false);

  // Undo soft-delete toast
  const [undoIds, setUndoIds] = useState<string[] | null>(null);
  const undoTimerRef = useRef<number | null>(null);

  // Editor modal state
  const [editingRecord, setEditingRecord] = useState<SourceReferenceRecord | null>(
    null
  );
  const [tagDraft, setTagDraft] = useState('');

  // Batch URL / list import modal
  const [showBatchModal, setShowBatchModal] = useState(false);
  const [showBulkWizard, setShowBulkWizard] = useState(false);
  const [showMigrationModal, setShowMigrationModal] = useState(false);
  const [batchRawText, setBatchRawText] = useState('');
  const [batchDefaultCategory, setBatchDefaultCategory] = useState('');
  const batchFileRef = useRef<HTMLInputElement>(null);
  const modalImageInputRef = useRef<HTMLInputElement>(null);

  // Bulk Image Upload modal state
  const [showBulkImageModal, setShowBulkImageModal] = useState(false);
  const [bulkQueue, setBulkQueue] = useState<PendingBulkImageItem[]>([]);
  const [bulkDragActive, setBulkDragActive] = useState(false);
  const [bulkSkipDuplicates, setBulkSkipDuplicates] = useState(true);
  const [bulkDefaultCategory, setBulkDefaultCategory] = useState('');
  const [bulkDefaultFolder, setBulkDefaultFolder] = useState('');
  const [bulkDefaultTags, setBulkDefaultTags] = useState('');
  const [bulkScanning, setBulkScanning] = useState(false);
  const [bulkProgress, setBulkProgress] = useState<BulkImportProgress | null>(null);
  const bulkAbortRef = useRef<AbortController | null>(null);
  const bulkFileInputRef = useRef<HTMLInputElement>(null);

  // Export modal state
  const [showExportModal, setShowExportModal] = useState(false);
  const [exportScope, setExportScope] = useState<'all' | 'filtered' | 'selected'>('filtered');
  const [exportFormat, setExportFormat] = useState<'zip' | 'json' | 'csv' | 'md'>('zip');
  const [isExporting, setIsExporting] = useState(false);

  const [checkingLinkIds, setCheckingLinkIds] = useState<Record<string, boolean>>({});
  const [checkingAllVisible, setCheckingAllVisible] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(null), 4000);
  };

  useEffect(() => {
    return () => {
      if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
      bulkAbortRef.current?.abort();
    };
  }, []);

  const saveBatch = async (records: SourceReferenceRecord[]) => {
    if (records.length === 0) return;
    if (onSaveReferencesBatch) {
      await onSaveReferencesBatch(records);
    } else {
      for (const rec of records) {
        await onSaveReference(rec);
      }
    }
  };

  const deleteBatch = async (ids: string[]) => {
    if (ids.length === 0) return;
    if (onDeleteReferencesBatch) {
      await onDeleteReferencesBatch(ids);
    } else {
      for (const id of ids) {
        await onDeleteReference(id);
      }
    }
  };

  const activeReferences = useMemo(
    () => references.filter((item) => !item.isDeleted),
    [references]
  );
  const trashedReferences = useMemo(
    () => references.filter((item) => Boolean(item.isDeleted)),
    [references]
  );

  const tabItems = activeTab === 'active' ? activeReferences : trashedReferences;

  const allCategories = useMemo(() => {
    const set = new Set<string>();
    tabItems.forEach((item) => {
      if (item.category.trim()) set.add(item.category.trim());
    });
    return Array.from(set).sort();
  }, [tabItems]);

  const allFolders = useMemo(() => {
    const set = new Set<string>();
    tabItems.forEach((item) => {
      if (item.folderName?.trim()) set.add(item.folderName.trim());
    });
    return Array.from(set).sort();
  }, [tabItems]);

  const allTags = useMemo(() => {
    const set = new Set<string>();
    tabItems.forEach((item) => {
      item.tags.forEach((tg) => {
        if (tg.trim()) set.add(tg.trim());
      });
    });
    return Array.from(set).sort();
  }, [tabItems]);

  const filteredReferences = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = tabItems.filter((item) => {
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (folderFilter !== 'all' && (item.folderName ?? '') !== folderFilter) return false;
      if (typeFilter !== 'all' && item.referenceType !== typeFilter) return false;
      if (copyrightFilter !== 'all' && item.copyrightStatus !== copyrightFilter) return false;
      if (permissionFilter !== 'all' && item.usagePermission !== permissionFilter) return false;
      if (tagFilter !== 'all' && !item.tags.includes(tagFilter)) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.creator.toLowerCase().includes(q) ||
        item.publisherOrPlatform.toLowerCase().includes(q) ||
        item.sourceUrl.toLowerCase().includes(q) ||
        item.notes.toLowerCase().includes(q) ||
        item.rightsNotes.toLowerCase().includes(q) ||
        (item.folderName ?? '').toLowerCase().includes(q) ||
        item.tags.some((tg) => tg.toLowerCase().includes(q))
      );
    });

    return filtered.sort((a, b) => {
      if (sortBy === 'dateAsc') return a.dateAdded - b.dateAdded;
      if (sortBy === 'titleAsc') {
        return (a.title || a.sourceUrl || '').localeCompare(
          b.title || b.sourceUrl || ''
        );
      }
      if (sortBy === 'pubDateDesc') {
        return (b.publicationDate || '').localeCompare(a.publicationDate || '');
      }
      return b.dateAdded - a.dateAdded;
    });
  }, [
    tabItems,
    searchQuery,
    categoryFilter,
    folderFilter,
    typeFilter,
    copyrightFilter,
    permissionFilter,
    tagFilter,
    sortBy,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredReferences.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const pagedReferences = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredReferences.slice(start, start + PAGE_SIZE);
  }, [filteredReferences, safePage]);

  useEffect(() => {
    setCurrentPage(1);
  }, [activeTab, searchQuery, categoryFilter, folderFilter, typeFilter, copyrightFilter, permissionFilter, tagFilter, sortBy]);

  useEffect(() => {
    setSelectedIds(new Set());
    setSelectionScope('custom');
    setBulkOpMode('none');
  }, [activeTab]);

  const hasActiveFilters =
    Boolean(searchQuery.trim()) ||
    categoryFilter !== 'all' ||
    folderFilter !== 'all' ||
    typeFilter !== 'all' ||
    copyrightFilter !== 'all' ||
    permissionFilter !== 'all' ||
    tagFilter !== 'all';

  // Count how many assets referenced by pendingDeleteIds are shared elsewhere
  const sharedAssetCountForPendingDelete = useMemo(() => {
    if (!pendingDeleteIds || pendingDeleteIds.length === 0) return 0;
    const idSet = new Set(pendingDeleteIds);
    const assetIds = new Set<string>();
    for (const ref of references) {
      if (idSet.has(ref.id) && ref.assetId) assetIds.add(ref.assetId);
    }
    let shared = 0;
    for (const assetId of assetIds) {
      const counts = countAssetOwnership(assetId, references, researchRecords, idSet);
      if (counts.isShared) shared += 1;
    }
    return shared;
  }, [pendingDeleteIds, references, researchRecords]);

  // ---------------------------------------------------------------------------
  // Selection helpers
  // ---------------------------------------------------------------------------
  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    setSelectionScope('custom');
  };

  const selectVisiblePage = () => {
    setSelectedIds(new Set(pagedReferences.map((item) => item.id)));
    setSelectionScope('page');
  };

  const selectAllMatching = () => {
    setSelectedIds(new Set(filteredReferences.map((item) => item.id)));
    setSelectionScope('all_matching');
  };

  const clearSelection = () => {
    setSelectedIds(new Set());
    setSelectionScope('custom');
    setBulkOpMode('none');
  };

  // ---------------------------------------------------------------------------
  // Bulk Organization handlers
  // ---------------------------------------------------------------------------
  const parseTagsCsv = (raw: string): string[] =>
    Array.from(
      new Set(
        raw
          .split(/[,，;；]/)
          .map((s) => s.trim())
          .filter(Boolean)
      )
    );

  const handleApplyBulkOrg = async () => {
    if (selectedIds.size === 0 || bulkOpMode === 'none') return;
    const targets = references.filter((item) => selectedIds.has(item.id));
    if (targets.length === 0) return;

    const now = Date.now();
    let updated: SourceReferenceRecord[] = [];
    if (bulkOpMode === 'add_tags') {
      const tagsToAdd = parseTagsCsv(bulkOpValue);
      if (tagsToAdd.length === 0) return;
      updated = targets.map((item) => ({
        ...item,
        tags: Array.from(new Set([...item.tags, ...tagsToAdd])),
        updatedAt: now,
      }));
    } else if (bulkOpMode === 'remove_tags') {
      const tagsToRemove = new Set(parseTagsCsv(bulkOpValue));
      if (tagsToRemove.size === 0) return;
      updated = targets.map((item) => ({
        ...item,
        tags: item.tags.filter((tg) => !tagsToRemove.has(tg)),
        updatedAt: now,
      }));
    } else if (bulkOpMode === 'category') {
      updated = targets.map((item) => ({
        ...item,
        category: bulkOpValue.trim(),
        updatedAt: now,
      }));
    } else if (bulkOpMode === 'folder') {
      updated = targets.map((item) => ({
        ...item,
        folderName: bulkOpValue.trim() || undefined,
        updatedAt: now,
      }));
    }

    await saveBatch(updated);
    setBulkOpMode('none');
    setBulkOpValue('');
    showToast(b.bulkUpdatedToast(updated.length));
  };

  const handleConfirmClearMetadata = async () => {
    if (selectedIds.size === 0) return;
    const targets = references.filter((item) => selectedIds.has(item.id));
    const now = Date.now();
    const updated = targets.map((item) => ({
      ...item,
      tags: clearMetaFields.tags ? [] : item.tags,
      category: clearMetaFields.category ? '' : item.category,
      folderName: clearMetaFields.folderName ? undefined : item.folderName,
      notes: clearMetaFields.notes ? '' : item.notes,
      updatedAt: now,
    }));
    await saveBatch(updated);
    setShowClearMetaModal(false);
    showToast(b.bulkUpdatedToast(updated.length));
  };

  // ---------------------------------------------------------------------------
  // Two-mode safe delete, Undo & Trash recovery
  // ---------------------------------------------------------------------------
  const triggerUndoBanner = (ids: string[]) => {
    if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
    setUndoIds(ids);
    undoTimerRef.current = window.setTimeout(() => setUndoIds(null), 9000);
  };

  const handleUndoTrash = async () => {
    if (!undoIds || undoIds.length === 0) return;
    const idSet = new Set(undoIds);
    const toRestore = references
      .filter((item) => idSet.has(item.id))
      .map((item) => ({
        ...item,
        isDeleted: false,
        deletedAt: undefined,
        detachedFromFile: false,
        updatedAt: Date.now(),
      }));
    await saveBatch(toRestore);
    setUndoIds(null);
    if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
    showToast(b.bulkUpdatedToast(toRestore.length));
  };

  const executePendingDelete = async () => {
    if (!pendingDeleteIds || pendingDeleteIds.length === 0) return;
    const ids = pendingDeleteIds;
    const idSet = new Set(ids);
    const targets = references.filter((item) => idSet.has(item.id));
    setPendingDeleteIds(null);
    clearSelection();

    const now = Date.now();
    if (deleteMode === 'trash' || deleteMode === 'keep_file') {
      const updated = targets.map((item) => ({
        ...item,
        isDeleted: true,
        deletedAt: now,
        detachedFromFile: deleteMode === 'keep_file' ? true : item.detachedFromFile,
        updatedAt: now,
      }));
      await saveBatch(updated);
      triggerUndoBanner(ids);
      return;
    }

    // Permanent delete with shared-asset reference counting
    const candidateAssetIds = Array.from(
      new Set(targets.map((item) => item.assetId).filter((x): x is string => Boolean(x)))
    );
    const unsharedAssetIds = candidateAssetIds.filter((assetId) => {
      const counts = countAssetOwnership(assetId, references, researchRecords, idSet);
      return !counts.isShared;
    });

    await deleteBatch(ids);
    if (unsharedAssetIds.length > 0 && onDeleteReferenceAssetsBatch) {
      await onDeleteReferenceAssetsBatch(unsharedAssetIds);
    }
    showToast(b.bulkUpdatedToast(ids.length));
  };

  const handleRestoreSelected = async (ids?: string[]) => {
    const targetIds = ids ?? Array.from(selectedIds);
    if (targetIds.length === 0) return;
    const idSet = new Set(targetIds);
    const updated = references
      .filter((item) => idSet.has(item.id))
      .map((item) => ({
        ...item,
        isDeleted: false,
        deletedAt: undefined,
        updatedAt: Date.now(),
      }));
    await saveBatch(updated);
    clearSelection();
    showToast(b.bulkUpdatedToast(updated.length));
  };

  const handleEmptyTrash = async () => {
    const ids = trashedReferences.map((item) => item.id);
    if (ids.length === 0) {
      setShowEmptyTrashConfirm(false);
      return;
    }
    const idSet = new Set(ids);
    const candidateAssetIds = Array.from(
      new Set(
        trashedReferences
          .map((item) => item.assetId)
          .filter((x): x is string => Boolean(x))
      )
    );
    const unsharedAssetIds = candidateAssetIds.filter((assetId) => {
      const counts = countAssetOwnership(assetId, references, researchRecords, idSet);
      return !counts.isShared;
    });
    await deleteBatch(ids);
    if (unsharedAssetIds.length > 0 && onDeleteReferenceAssetsBatch) {
      await onDeleteReferenceAssetsBatch(unsharedAssetIds);
    }
    setShowEmptyTrashConfirm(false);
    clearSelection();
    showToast(b.bulkUpdatedToast(ids.length));
  };

  // ---------------------------------------------------------------------------
  // Bulk Image Upload Queue (handles 1,127+ files safely)
  // ---------------------------------------------------------------------------
  const addFilesToBulkQueue = async (files: FileList | File[] | null) => {
    if (!files || files.length === 0) return;
    const list = Array.from(files);
    const validItems: PendingBulkImageItem[] = [];
    let skippedUnsupported = 0;

    list.forEach((file, idx) => {
      if (!isSupportedImageFile(file)) {
        skippedUnsupported += 1;
        return;
      }
      validItems.push({
        queueId: `q_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 7)}`,
        file,
        fileName: file.name,
        size: file.size,
        mimeType: file.type || 'image/png',
        status: 'pending',
      });
    });

    if (skippedUnsupported > 0) {
      showToast(`${b.noImageMatches} (${skippedUnsupported})`);
    }
    if (validItems.length === 0) return;

    const merged = [...bulkQueue, ...validItems];
    setBulkQueue(merged);
    setBulkProgress(null);

    // Background duplicate hash scan (bounded sequential check for small/medium batches;
    // for huge batches >250 files, hashing also runs safely inside runBulkImageImportQueue)
    if (merged.length <= 250) {
      setBulkScanning(true);
      const existingByHash = new Map<string, string>();
      for (const ref of activeReferences) {
        if (ref.contentHash) existingByHash.set(ref.contentHash, ref.title || ref.imageFileName || ref.id);
      }
      const seenBatch = new Map<string, string>();
      const scanned = merged.map((item) => ({ ...item }));
      for (let i = 0; i < scanned.length; i++) {
        const it = scanned[i];
        try {
          const hash = it.hash || (await computeBlobSha256(it.file));
          it.hash = hash;
          if (existingByHash.has(hash)) {
            it.status = 'duplicate';
            it.duplicateReason = 'existing';
            it.duplicateOfTitle = existingByHash.get(hash);
          } else if (seenBatch.has(hash)) {
            it.status = 'duplicate';
            it.duplicateReason = 'in_batch';
            it.duplicateOfTitle = seenBatch.get(hash);
          } else {
            seenBatch.set(hash, it.fileName);
            if (it.status === 'duplicate') it.status = 'pending';
          }
        } catch {
          // Leave as pending; worker will report per-file errors safely
        }
      }
      setBulkQueue(scanned);
      setBulkScanning(false);
    }
  };

  const bulkStats = useMemo(() => {
    let totalBytes = 0;
    let dups = 0;
    for (const it of bulkQueue) {
      totalBytes += it.size;
      if (it.status === 'duplicate') dups += 1;
    }
    return {
      totalBytes,
      mb: (totalBytes / (1024 * 1024)).toFixed(1),
      dups,
      unique: Math.max(0, bulkQueue.length - dups),
    };
  }, [bulkQueue]);

  const handleStartBulkImageImport = async () => {
    if (bulkQueue.length === 0) return;
    const controller = new AbortController();
    bulkAbortRef.current = controller;

    const saveAssetFn =
      onSaveReferenceAsset ??
      (async () => {
        /* fallback keeps inline blob if store adapter omitted */
      });
    const hasAssetFn = onHasReferenceAsset ?? (async () => false);

    try {
      const res = await runBulkImageImportQueue({
        items: bulkQueue,
        existingReferences: references,
        defaultCategory: bulkDefaultCategory,
        defaultFolder: bulkDefaultFolder,
        defaultTags: parseTagsCsv(bulkDefaultTags),
        skipDuplicates: bulkSkipDuplicates,
        concurrency: 3,
        signal: controller.signal,
        saveAsset: saveAssetFn,
        hasAsset: hasAssetFn,
        saveReference: async (record) => {
          await onSaveReference(
            onSaveReferenceAsset
              ? record
              : {
                  ...record,
                  imageBlob: bulkQueue.find((q) => q.fileName === record.imageFileName)?.file,
                }
          );
        },
        onProgress: (p) => setBulkProgress(p),
      });
      setBulkQueue(res.updatedItems);
      setBulkProgress(res.progress);
      if (res.progress.succeeded > 0) {
        showToast(r.batchImportedNotice(res.progress.succeeded));
      }
    } finally {
      bulkAbortRef.current = null;
    }
  };

  // ---------------------------------------------------------------------------
  // Link Checking & Batch URL Import
  // ---------------------------------------------------------------------------
  const handleCheckSingleLink = async (item: SourceReferenceRecord) => {
    if (!item.sourceUrl.trim()) return;
    if (!isOnline) {
      showToast(r.linkCheckNoticeOffline);
      return;
    }
    setCheckingLinkIds((prev) => ({ ...prev, [item.id]: true }));
    try {
      const outcome = await checkSourceUrlAvailability(item.sourceUrl, item.linkStatus);
      if (!outcome.checked) {
        showToast(r.linkCheckNoticeOffline);
        return;
      }
      await onSaveReference({
        ...item,
        linkStatus: outcome.status,
        linkCheckedAt: outcome.checkedAt,
        linkStatusDetail: outcome.detail,
        updatedAt: Date.now(),
      });
    } finally {
      setCheckingLinkIds((prev) => ({ ...prev, [item.id]: false }));
    }
  };

  const handleCheckVisibleLinks = async () => {
    if (!isOnline) {
      showToast(r.linkCheckNoticeOffline);
      return;
    }
    const targets = pagedReferences.filter((item) => item.sourceUrl.trim());
    if (targets.length === 0) return;
    setCheckingAllVisible(true);
    let count = 0;
    try {
      for (const item of targets) {
        const outcome = await checkSourceUrlAvailability(item.sourceUrl, item.linkStatus);
        if (outcome.checked) {
          count++;
          await onSaveReference({
            ...item,
            linkStatus: outcome.status,
            linkCheckedAt: outcome.checkedAt,
            linkStatusDetail: outcome.detail,
            updatedAt: Date.now(),
          });
        }
      }
      showToast(r.linkCheckDoneNotice(count));
    } finally {
      setCheckingAllVisible(false);
    }
  };

  const handleRunBatchImport = async () => {
    const parsed = parseBatchReferenceInput(batchRawText, {
      defaultCategory: batchDefaultCategory,
    });
    if (parsed.length === 0) return;
    await saveBatch(parsed);
    setShowBatchModal(false);
    setBatchRawText('');
    setBatchDefaultCategory('');
    showToast(r.batchImportedNotice(parsed.length));
  };

  // ---------------------------------------------------------------------------
  // Scoped Export (JSON / CSV / ZIP with originals / Markdown)
  // ---------------------------------------------------------------------------
  const handleRunScopedExport = async () => {
    const records =
      exportScope === 'all'
        ? activeReferences
        : exportScope === 'selected'
          ? references.filter((item) => selectedIds.has(item.id))
          : filteredReferences;

    if (records.length === 0) return;
    setIsExporting(true);
    const dateStamp = new Date().toISOString().slice(0, 10);
    try {
      if (exportFormat === 'csv') {
        const csv = '\ufeff' + exportReferencesToCsv(records);
        const filename = `source-references-${dateStamp}.csv`;
        triggerBlobDownload(new Blob([csv], { type: 'text/csv;charset=utf-8' }), filename);
        showToast(b.exportDoneToast(filename));
      } else if (exportFormat === 'md') {
        const md = exportReferencesToMarkdown(records);
        const filename = `source-references-${dateStamp}.md`;
        triggerBlobDownload(new Blob([md], { type: 'text/markdown;charset=utf-8' }), filename);
        showToast(b.exportDoneToast(filename));
      } else if (exportFormat === 'json') {
        const json = exportReferencesToJson(records);
        const filename = `source-references-${dateStamp}.json`;
        triggerBlobDownload(new Blob([json], { type: 'application/json;charset=utf-8' }), filename);
        showToast(b.exportDoneToast(filename));
      } else {
        // ZIP backup with untouched original files
        const zip = new JSZip();
        const assetsFolder = zip.folder('assets');
        const usedAssetIds = new Set<string>();
        const serialized = records.map((rec) => {
          const { imageBlob, ...rest } = rec;
          let blobAssetKey: string | undefined;
          const origBlob = getReferenceDisplayBlob(
            rec,
            rec.assetId ? assetById.get(rec.assetId) : undefined,
            false
          );
          if (rec.assetId && origBlob && assetsFolder && !usedAssetIds.has(rec.assetId)) {
            usedAssetIds.add(rec.assetId);
            const safeName = (rec.imageFileName || `${rec.assetId}.bin`).replace(/[^\w.-]/g, '_');
            blobAssetKey = `assets/${rec.assetId}_${safeName}`;
            assetsFolder.file(`${rec.assetId}_${safeName}`, origBlob);
          } else if (!rec.assetId && imageBlob && assetsFolder) {
            const safeName = (rec.imageFileName || `${rec.id}.bin`).replace(/[^\w.-]/g, '_');
            blobAssetKey = `assets/ref_${rec.id}_${safeName}`;
            assetsFolder.file(`ref_${rec.id}_${safeName}`, imageBlob);
          }
          return {
            ...rest,
            hasBinaryBlob: Boolean(origBlob),
            blobAssetKey,
          };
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
              categories: ['references'],
              canvasItems: [],
              chatThreads: [],
              archiveRecords: [],
              sourceReferences: serialized,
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
        const filename = `source-references-backup-${dateStamp}.zip`;
        triggerBlobDownload(zipBlob, filename);
        showToast(b.exportDoneToast(filename));
      }
      setShowExportModal(false);
    } finally {
      setIsExporting(false);
    }
  };

  const renderLinkStatusBadge = (status: ReferenceLinkStatus) => {
    const cls =
      status === 'available'
        ? 'bg-[#EBF2EF] dark:bg-[#22352E] text-[#2F5E4E] dark:text-[#88C7B0]'
        : status === 'redirected'
          ? 'bg-sky-50 dark:bg-sky-950/50 text-sky-800 dark:text-sky-200'
          : status === 'unavailable'
            ? 'bg-red-50 dark:bg-red-950/50 text-red-800 dark:text-red-300'
            : status === 'check_failed'
              ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-200'
              : 'bg-[#EFECE5] dark:bg-[#2A2C29] text-[#6E6C66] dark:text-[#9D9A93]';
    return (
      <span className={`px-2 py-0.5 rounded text-[10.5px] font-medium ${cls}`}>
        {r.linkStatuses[status]}
      </span>
    );
  };

  const renderWorkspaceLinks = (item: SourceReferenceRecord) => {
    const messyLinks = canvasItems.filter((c) => item.linkedMessyItemIds.includes(c.id));
    const canvasLinks = creativeCanvases.filter((cc) => item.linkedCanvasIds.includes(cc.id));
    if (messyLinks.length === 0 && canvasLinks.length === 0) return null;
    return (
      <div className="flex flex-wrap gap-1.5 pt-1">
        {messyLinks.map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => onJumpToMessyItem(m.id)}
            className="text-[10.5px] px-2 py-0.5 rounded bg-[#EFECE5] dark:bg-[#2A2C29] text-[#2F5E4E] dark:text-[#88C7B0] hover:underline cursor-pointer"
          >
            {m.title || m.fileName || m.id}
          </button>
        ))}
        {canvasLinks.map((cc) => (
          <button
            key={cc.id}
            type="button"
            onClick={() => onJumpToCreativeCanvas(cc.id)}
            className="text-[10.5px] px-2 py-0.5 rounded bg-[#EFECE5] dark:bg-[#2A2C29] text-[#4C6473] dark:text-[#8EB6CC] hover:underline cursor-pointer"
          >
            {cc.title}
          </button>
        ))}
      </div>
    );
  };

  const quotaPct = storageHealth ? Math.round(storageHealth.usageRatio * 100) : null;

  return (
    <div className="h-full flex flex-col bg-[#F6F5F0] dark:bg-[#161715] overflow-hidden">
      <input
        ref={batchFileRef}
        type="file"
        accept=".txt,.csv,.json,text/plain,text/csv,application/json"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) {
            void f.text().then((txt) => setBatchRawText(txt));
          }
          e.target.value = '';
        }}
      />

      {/* Header */}
      <header className="px-4 sm:px-6 py-4 bg-[#FAF9F5] dark:bg-[#1C1D1B] border-b border-[#1E1F1C]/10 dark:border-white/10 space-y-3 shrink-0">
        <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Bookmark className="w-5 h-5 text-[#2F5E4E] dark:text-[#78C4A8] shrink-0" />
              <h2 className="text-lg font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                {r.title}
              </h2>
            </div>
            <p className="text-xs text-[#6E6C66] dark:text-[#9D9A93] mt-1">
              {r.subtitle}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowMigrationModal(true)}
              className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-[#1E1F1C]/15 dark:border-white/15 bg-white dark:bg-[#232421] text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#EFECE5] dark:hover:bg-[#2A2C29] cursor-pointer"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              <span>{migrationCopy.openBtn}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowBulkWizard(true)}
              className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-[#2F5E4E]/35 dark:border-[#78C4A8]/35 bg-[#EBF2EF] dark:bg-[#22352E] text-[#2F5E4E] dark:text-[#88C7B0] hover:bg-[#DFECE6] dark:hover:bg-[#294037] cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{bulkWizardCopy.openBtn}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setBulkProgress(null);
                setShowBulkImageModal(true);
              }}
              className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-[#1E1F1C]/15 dark:border-white/15 bg-white dark:bg-[#232421] text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#EFECE5] dark:hover:bg-[#2A2C29] cursor-pointer"
            >
              <ImagePlus className="w-3.5 h-3.5" />
              <span>{b.bulkUploadBtn}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowBatchModal(true)}
              className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-[#1E1F1C]/15 dark:border-white/15 bg-white dark:bg-[#232421] text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#EFECE5] dark:hover:bg-[#2A2C29] cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{r.batchImportBtn}</span>
            </button>
            <button
              type="button"
              disabled={activeReferences.length === 0 && trashedReferences.length === 0}
              onClick={() => {
                setExportScope(selectedIds.size > 0 ? 'selected' : hasActiveFilters ? 'filtered' : 'all');
                setShowExportModal(true);
              }}
              className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-[#1E1F1C]/15 dark:border-white/15 bg-white dark:bg-[#232421] text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#EFECE5] dark:hover:bg-[#2A2C29] disabled:opacity-40 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setTagDraft('');
                setEditingRecord(createBlankReferenceRecord());
              }}
              className="flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg bg-[#2F5E4E] hover:bg-[#264D40] text-white cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{r.addBtn}</span>
            </button>
          </div>
        </div>

        {/* Active / Trash Tabs & Disclaimers */}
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
              {b.tabActive(activeReferences.length)}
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
              {b.tabTrash(trashedReferences.length)}
            </button>
          </div>

          <div className="flex-1 min-w-[240px] flex items-start gap-2 rounded-lg bg-[#F4F1EA] dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 px-3 py-1.5 text-[11px] text-[#5D5B55] dark:text-[#A8A49B]">
            <ShieldAlert className="w-3.5 h-3.5 mt-0.5 shrink-0 text-[#8C6D3F] dark:text-[#D5B57B]" />
            <span>{r.rightsDisclaimer}</span>
          </div>

          {!isOnline && (
            <div className="flex items-start gap-2 rounded-lg bg-amber-50 dark:bg-amber-950/45 border border-amber-200 dark:border-amber-900 px-3 py-1.5 text-[11px] text-amber-900 dark:text-amber-200">
              <WifiOff className="w-3.5 h-3.5 mt-0.5 shrink-0" />
              <span>{r.offlineLinkBanner}</span>
            </div>
          )}
        </div>

        {storageHealth?.isLowSpace && quotaPct !== null && (
          <div className="rounded-lg bg-amber-50 dark:bg-amber-950/45 border border-amber-300 dark:border-amber-800 px-3 py-2 text-xs text-amber-900 dark:text-amber-200 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              <strong>{b.quotaWarningTitle}:</strong> {b.quotaWarningBody(String(quotaPct))}
            </span>
          </div>
        )}

        {undoIds && (
          <div className="rounded-lg bg-[#1E1F1C] dark:bg-[#ECEAE4] text-white dark:text-[#1E1F1C] px-3 py-2 text-xs flex items-center justify-between gap-3">
            <span>{b.undoToast(undoIds.length)}</span>
            <button
              type="button"
              onClick={() => void handleUndoTrash()}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#2F5E4E] text-white font-medium cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>{b.undoBtn}</span>
            </button>
          </div>
        )}

        {notice && (
          <div className="rounded-lg bg-[#EBF2EF] dark:bg-[#22352E] border border-[#2F5E4E]/25 px-3 py-2 text-xs text-[#2F5E4E] dark:text-[#88C7B0] flex items-center gap-2">
            <Check className="w-3.5 h-3.5 shrink-0" />
            <span>{notice}</span>
          </div>
        )}
      </header>

      {/* Search, Filters & View Switcher */}
      <div className="px-4 sm:px-6 py-3 bg-[#FAF9F5] dark:bg-[#1C1D1B] border-b border-[#1E1F1C]/10 dark:border-white/10 space-y-2.5 shrink-0 text-xs">
        {activeTab === 'trash' && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-900/60 px-3 py-2 text-[11.5px] text-amber-900 dark:text-amber-200">
            <span>{b.trashBanner}</span>
            {trashedReferences.length > 0 && (
              <button
                type="button"
                onClick={() => setShowEmptyTrashConfirm(true)}
                className="px-2.5 py-1 rounded bg-red-700 hover:bg-red-800 text-white font-medium cursor-pointer"
              >
                {b.emptyTrashBtn}
              </button>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-[#7A7770] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={r.searchPlaceholder}
              className="w-full pl-8 pr-3 py-1.5 rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4] focus:outline-none focus:border-[#2F5E4E]"
            />
          </div>

          {activeTab === 'active' && (
            <button
              type="button"
              disabled={
                checkingAllVisible ||
                !isOnline ||
                pagedReferences.every((item) => !item.sourceUrl.trim())
              }
              onClick={() => void handleCheckVisibleLinks()}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#EFECE5] dark:bg-[#2A2C29] hover:bg-[#E5E0D5] dark:hover:bg-[#353733] text-[#1E1F1C] dark:text-[#ECEAE4] disabled:opacity-45 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${checkingAllVisible ? 'animate-spin' : ''}`} />
              <span>{checkingAllVisible ? r.checkingLinksBtn : r.checkVisibleLinksBtn}</span>
            </button>
          )}

          <div className="flex items-center rounded-md bg-[#EFECE5] dark:bg-[#171816] p-0.5 border border-[#1E1F1C]/10 dark:border-white/10">
            <button
              type="button"
              onClick={() => setViewMode('gallery')}
              className={`flex items-center gap-1 px-2.5 py-1 rounded text-[11.5px] font-medium cursor-pointer ${
                viewMode === 'gallery'
                  ? 'bg-white dark:bg-[#2A2C29] text-[#1E1F1C] dark:text-[#ECEAE4] shadow-xs'
                  : 'text-[#6E6C66] dark:text-[#9D9A93]'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>{r.galleryView}</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`flex items-center gap-1 px-2.5 py-1 rounded text-[11.5px] font-medium cursor-pointer ${
                viewMode === 'list'
                  ? 'bg-white dark:bg-[#2A2C29] text-[#1E1F1C] dark:text-[#ECEAE4] shadow-xs'
                  : 'text-[#6E6C66] dark:text-[#9D9A93]'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              <span>{r.listView}</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-2.5 py-1 rounded bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4]"
          >
            <option value="all">{r.filterCategoryAll}</option>
            {allCategories.map((cat) => (
              <option key={cat} value={cat}>{cat}</option>
            ))}
          </select>

          {allFolders.length > 0 && (
            <select
              value={folderFilter}
              onChange={(e) => setFolderFilter(e.target.value)}
              className="px-2.5 py-1 rounded bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4]"
            >
              <option value="all">{b.folderFilterAll}</option>
              {allFolders.map((fn) => (
                <option key={fn} value={fn}>{fn}</option>
              ))}
            </select>
          )}

          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as 'all' | ReferenceType)}
            className="px-2.5 py-1 rounded bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4]"
          >
            <option value="all">{r.filterTypeAll}</option>
            {(Object.keys(r.refTypes) as ReferenceType[]).map((key) => (
              <option key={key} value={key}>{r.refTypes[key]}</option>
            ))}
          </select>

          <select
            value={copyrightFilter}
            onChange={(e) => setCopyrightFilter(e.target.value as 'all' | ReferenceCopyrightStatus)}
            className="px-2.5 py-1 rounded bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4]"
          >
            <option value="all">{r.filterCopyrightAll}</option>
            {(Object.keys(r.copyrightStatuses) as ReferenceCopyrightStatus[]).map((key) => (
              <option key={key} value={key}>{r.copyrightStatuses[key]}</option>
            ))}
          </select>

          <select
            value={permissionFilter}
            onChange={(e) => setPermissionFilter(e.target.value as 'all' | ReferenceUsagePermission)}
            className="px-2.5 py-1 rounded bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4]"
          >
            <option value="all">{r.filterPermissionAll}</option>
            {(Object.keys(r.usagePermissions) as ReferenceUsagePermission[]).map((key) => (
              <option key={key} value={key}>{r.usagePermissions[key]}</option>
            ))}
          </select>

          {allTags.length > 0 && (
            <select
              value={tagFilter}
              onChange={(e) => setTagFilter(e.target.value)}
              className="px-2.5 py-1 rounded bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4]"
            >
              <option value="all">{r.filterTagAll}</option>
              {allTags.map((tg) => (
                <option key={tg} value={tg}>#{tg}</option>
              ))}
            </select>
          )}

          <select
            value={sortBy}
            onChange={(e) =>
              setSortBy(e.target.value as 'dateDesc' | 'dateAsc' | 'titleAsc' | 'pubDateDesc')
            }
            className="px-2.5 py-1 rounded bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4]"
          >
            <option value="dateDesc">{r.sortDateDesc}</option>
            <option value="dateAsc">{r.sortDateAsc}</option>
            <option value="titleAsc">{r.sortTitleAsc}</option>
            <option value="pubDateDesc">{r.sortPubDateDesc}</option>
          </select>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setCategoryFilter('all');
                setFolderFilter('all');
                setTypeFilter('all');
                setCopyrightFilter('all');
                setPermissionFilter('all');
                setTagFilter('all');
              }}
              className="px-2 py-1 text-[11px] text-[#2F5E4E] dark:text-[#88C7B0] hover:underline cursor-pointer"
            >
              {r.clearFilters}
            </button>
          )}

          <span className="ml-auto text-[11px] text-[#6E6C66] dark:text-[#9D9A93] font-tabular">
            {r.countLabel(filteredReferences.length, tabItems.length)}
          </span>
        </div>

        {/* Selection & Bulk Toolbar */}
        {filteredReferences.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 pt-1.5 border-t border-[#1E1F1C]/8 dark:border-white/8">
            <button
              type="button"
              onClick={selectVisiblePage}
              className="px-2 py-1 rounded bg-[#EFECE5] dark:bg-[#2A2C29] text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#E5E0D5] cursor-pointer"
            >
              {b.selectPage} ({pagedReferences.length})
            </button>
            {filteredReferences.length > pagedReferences.length && (
              <button
                type="button"
                onClick={selectAllMatching}
                className="px-2 py-1 rounded bg-[#EFECE5] dark:bg-[#2A2C29] text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#E5E0D5] cursor-pointer"
              >
                {b.selectAllMatching(filteredReferences.length)}
              </button>
            )}
            {selectedIds.size > 0 && (
              <>
                <button
                  type="button"
                  onClick={clearSelection}
                  className="px-2 py-1 text-[#6E6C66] dark:text-[#9D9A93] hover:underline cursor-pointer"
                >
                  {b.deselectAll}
                </button>
                <span className="px-2 py-0.5 rounded bg-[#EBF2EF] dark:bg-[#22352E] text-[#2F5E4E] dark:text-[#88C7B0] font-medium">
                  {b.selectedCount(selectedIds.size)}
                  {selectionScope === 'page'
                    ? ` · ${b.scopePage}`
                    : selectionScope === 'all_matching'
                      ? ` · ${b.scopeAllMatching}`
                      : ''}
                </span>

                {activeTab === 'active' ? (
                  <div className="flex flex-wrap items-center gap-1.5 ml-auto">
                    <button
                      type="button"
                      onClick={() => {
                        setBulkOpMode('add_tags');
                        setBulkOpValue('');
                      }}
                      className="px-2 py-1 rounded bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 cursor-pointer"
                    >
                      {b.bulkAddTags}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setBulkOpMode('remove_tags');
                        setBulkOpValue('');
                      }}
                      className="px-2 py-1 rounded bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 cursor-pointer"
                    >
                      {b.bulkRemoveTags}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setBulkOpMode('category');
                        setBulkOpValue('');
                      }}
                      className="px-2 py-1 rounded bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 cursor-pointer"
                    >
                      {b.bulkChangeCategory}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setBulkOpMode('folder');
                        setBulkOpValue('');
                      }}
                      className="px-2 py-1 rounded bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 cursor-pointer"
                    >
                      {b.bulkMoveFolder}
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowClearMetaModal(true)}
                      className="px-2 py-1 rounded bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 cursor-pointer"
                    >
                      {b.bulkClearMetadata}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDeleteMode('trash');
                        setPendingDeleteIds(Array.from(selectedIds));
                      }}
                      className="px-2.5 py-1 rounded bg-red-700 hover:bg-red-800 text-white font-medium cursor-pointer"
                    >
                      {b.bulkDelete}
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-1.5 ml-auto">
                    <button
                      type="button"
                      onClick={() => void handleRestoreSelected()}
                      className="px-2.5 py-1 rounded bg-[#2F5E4E] hover:bg-[#264D40] text-white font-medium cursor-pointer"
                    >
                      {b.restoreSelected}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDeleteMode('permanent');
                        setPendingDeleteIds(Array.from(selectedIds));
                      }}
                      className="px-2.5 py-1 rounded bg-red-700 hover:bg-red-800 text-white font-medium cursor-pointer"
                    >
                      {b.permanentDeleteSelected}
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {bulkOpMode !== 'none' && selectedIds.size > 0 && (
          <div className="flex flex-wrap items-center gap-2 rounded-lg bg-[#EFECE5]/80 dark:bg-[#232421] px-3 py-2 border border-[#1E1F1C]/10 dark:border-white/10">
            <span className="font-medium text-[#1E1F1C] dark:text-[#ECEAE4]">
              {bulkOpMode === 'add_tags'
                ? b.bulkAddTags
                : bulkOpMode === 'remove_tags'
                  ? b.bulkRemoveTags
                  : bulkOpMode === 'category'
                    ? b.bulkChangeCategory
                    : b.bulkMoveFolder}
              :
            </span>
            <input
              type="text"
              value={bulkOpValue}
              onChange={(e) => setBulkOpValue(e.target.value)}
              placeholder={
                bulkOpMode === 'category'
                  ? b.bulkCategoryPlaceholder
                  : bulkOpMode === 'folder'
                    ? b.bulkFolderPlaceholder
                    : b.bulkTagsPlaceholder
              }
              className="flex-1 min-w-[180px] px-2.5 py-1 rounded bg-white dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4]"
            />
            <button
              type="button"
              onClick={() => void handleApplyBulkOrg()}
              className="px-3 py-1 rounded bg-[#2F5E4E] text-white font-medium cursor-pointer"
            >
              {b.bulkApply}
            </button>
            <button
              type="button"
              onClick={() => {
                setBulkOpMode('none');
                setBulkOpValue('');
              }}
              className="px-2 py-1 text-[#6E6C66] dark:text-[#9D9A93] cursor-pointer"
            >
              {r.cancelBtn}
            </button>
          </div>
        )}
      </div>

      {/* Main Content Area */}
      <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6">
        {tabItems.length === 0 ? (
          <div className="max-w-lg mx-auto mt-10 rounded-xl border border-dashed border-[#1E1F1C]/15 dark:border-white/15 bg-white/60 dark:bg-[#232421]/60 p-8 text-center space-y-3">
            <Bookmark className="w-8 h-8 mx-auto text-[#7A7770]" />
            <h3 className="text-sm font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
              {activeTab === 'trash' ? b.tabTrash(0) : r.emptyTitle}
            </h3>
            <p className="text-xs text-[#6E6C66] dark:text-[#9D9A93] leading-relaxed">
              {activeTab === 'trash' ? b.trashBanner : r.emptyDesc}
            </p>
            {activeTab === 'active' && (
              <div className="flex flex-wrap justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setTagDraft('');
                    setEditingRecord(createBlankReferenceRecord());
                  }}
                  className="px-3.5 py-2 text-xs font-medium rounded-lg bg-[#2F5E4E] hover:bg-[#264D40] text-white cursor-pointer"
                >
                  {r.addBtn}
                </button>
                <button
                  type="button"
                  onClick={() => setShowBulkImageModal(true)}
                  className="px-3.5 py-2 text-xs font-medium rounded-lg bg-[#EFECE5] dark:bg-[#2A2C29] text-[#1E1F1C] dark:text-[#ECEAE4] cursor-pointer"
                >
                  {b.bulkUploadBtn}
                </button>
              </div>
            )}
          </div>
        ) : filteredReferences.length === 0 ? (
          <div className="text-center py-12 text-xs text-[#6E6C66] dark:text-[#9D9A93]">
            {r.noMatches}
          </div>
        ) : viewMode === 'gallery' ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 max-w-7xl mx-auto">
            {pagedReferences.map((item) => {
              const displayBlob = getReferenceDisplayBlob(
                item,
                item.assetId ? assetById.get(item.assetId) : undefined,
                true
              );
              const isSelected = selectedIds.has(item.id);
              return (
                <article
                  key={item.id}
                  className={`rounded-xl bg-white dark:bg-[#232421] border overflow-hidden flex flex-col transition-colors ${
                    isSelected
                      ? 'border-[#2F5E4E] ring-2 ring-[#2F5E4E]/25'
                      : 'border-[#1E1F1C]/10 dark:border-white/10'
                  }`}
                >
                  {displayBlob ? (
                    <div className="relative h-44 bg-[#EFECE5] dark:bg-[#171816] border-b border-[#1E1F1C]/8 dark:border-white/8 overflow-hidden">
                      <RefImagePreview
                        blob={displayBlob}
                        alt={item.title || r.unnamedRef}
                        className="w-full h-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => toggleSelect(item.id)}
                        aria-label="Select item"
                        className="absolute top-2 left-2 p-1 rounded bg-white/90 dark:bg-[#1C1D1B]/90 shadow-xs text-[#2F5E4E] cursor-pointer"
                      >
                        {isSelected ? <CheckSquare className="w-4 h-4" /> : <Square className="w-4 h-4 text-[#6E6C66]" />}
                      </button>
                    </div>
                  ) : (
                    <div className="px-4 pt-3 pb-1 flex items-center justify-between text-[11px] text-[#6E6C66] dark:text-[#9D9A93]">
                      <button
                        type="button"
                        onClick={() => toggleSelect(item.id)}
                        className="inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        {isSelected ? <CheckSquare className="w-3.5 h-3.5 text-[#2F5E4E]" /> : <Square className="w-3.5 h-3.5" />}
                        <span>{r.refTypes[item.referenceType]}</span>
                      </button>
                      {item.category && (
                        <span className="px-1.5 py-0.5 rounded bg-[#EFECE5] dark:bg-[#2A2C29]">
                          {item.category}
                        </span>
                      )}
                    </div>
                  )}

                  <div className="p-4 flex-1 flex flex-col gap-2 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-sm font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] break-words">
                        {item.title || r.unnamedRef}
                      </h3>
                      {displayBlob && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#EFECE5] dark:bg-[#2A2C29] text-[#5D5B55] dark:text-[#A8A49B] shrink-0">
                          {r.refTypes[item.referenceType]}
                        </span>
                      )}
                    </div>

                    <div className="text-[11.5px] text-[#5D5B55] dark:text-[#A8A49B] space-y-0.5">
                      <div>
                        {item.creator || r.unknownCreator}
                        {item.publisherOrPlatform ? ` · ${item.publisherOrPlatform}` : ''}
                        {item.publicationDate ? ` · ${item.publicationDate}` : ''}
                      </div>
                      {item.folderName && (
                        <div className="inline-flex items-center gap-1 text-[10.5px] text-[#6E6C66] dark:text-[#9D9A93]">
                          <Folder className="w-3 h-3" />
                          <span>{item.folderName}</span>
                        </div>
                      )}
                    </div>

                    {item.sourceUrl ? (
                      <div className="flex items-center gap-1.5 text-[11px] min-w-0">
                        <Globe className="w-3 h-3 shrink-0 text-[#6E6C66]" />
                        <a
                          href={item.sourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="truncate text-[#2F5E4E] dark:text-[#78C4A8] hover:underline"
                          title={item.sourceUrl}
                        >
                          {item.sourceUrl}
                        </a>
                        <ExternalLink className="w-3 h-3 shrink-0 text-[#6E6C66]" />
                      </div>
                    ) : (
                      <div className="text-[11px] text-[#8A8780] italic">
                        {r.noSourceUrl}
                      </div>
                    )}

                    <div className="flex flex-wrap gap-1 pt-0.5">
                      <span className="px-2 py-0.5 rounded bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/10 dark:border-white/10 text-[10.5px] text-[#4F4D47] dark:text-[#C2BEB5]">
                        {r.copyrightStatuses[item.copyrightStatus]}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/10 dark:border-white/10 text-[10.5px] text-[#4F4D47] dark:text-[#C2BEB5]">
                        {r.usagePermissions[item.usagePermission]}
                      </span>
                      {item.detachedFromFile && (
                        <span className="px-2 py-0.5 rounded bg-sky-50 dark:bg-sky-950/40 text-sky-800 dark:text-sky-200 text-[10.5px]">
                          {b.detachedBadge}
                        </span>
                      )}
                      {item.sourceUrl && renderLinkStatusBadge(item.linkStatus)}
                    </div>

                    {item.notes && (
                      <p className="text-[11.5px] text-[#4F4D47] dark:text-[#C2BEB5] line-clamp-3">
                        {item.notes}
                      </p>
                    )}

                    {item.tags.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {item.tags.map((tg) => (
                          <span key={tg} className="text-[10.5px] text-[#6E6C66] dark:text-[#9D9A93]">
                            #{tg}
                          </span>
                        ))}
                      </div>
                    )}

                    {renderWorkspaceLinks(item)}

                    <div className="mt-auto pt-2 border-t border-[#1E1F1C]/8 dark:border-white/8 flex flex-wrap items-center gap-1.5">
                      {activeTab === 'active' ? (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setTagDraft('');
                              setEditingRecord({ ...item });
                            }}
                            className="px-2.5 py-1 rounded bg-[#EFECE5] dark:bg-[#2A2C29] text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#E5E0D5] cursor-pointer"
                          >
                            {r.editBtn}
                          </button>
                          {item.sourceUrl && (
                            <button
                              type="button"
                              disabled={Boolean(checkingLinkIds[item.id]) || !isOnline}
                              onClick={() => void handleCheckSingleLink(item)}
                              className="px-2.5 py-1 rounded bg-[#EFECE5] dark:bg-[#2A2C29] text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#E5E0D5] disabled:opacity-45 cursor-pointer"
                            >
                              {checkingLinkIds[item.id] ? '...' : r.checkLinkBtn}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setDeleteMode('trash');
                              setPendingDeleteIds([item.id]);
                            }}
                            className="p-1 text-[#7A7770] hover:text-red-700 dark:hover:text-red-400 cursor-pointer ml-auto"
                            aria-label={r.deleteBtn}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => void handleRestoreSelected([item.id])}
                            className="px-2.5 py-1 rounded bg-[#2F5E4E] text-white cursor-pointer"
                          >
                            {b.restoreSelected}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setDeleteMode('permanent');
                              setPendingDeleteIds([item.id]);
                            }}
                            className="px-2.5 py-1 rounded bg-red-700 text-white cursor-pointer ml-auto"
                          >
                            {b.permanentDeleteSelected}
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="max-w-6xl mx-auto space-y-2.5">
            {pagedReferences.map((item) => {
              const displayBlob = getReferenceDisplayBlob(
                item,
                item.assetId ? assetById.get(item.assetId) : undefined,
                true
              );
              const isSelected = selectedIds.has(item.id);
              return (
                <article
                  key={item.id}
                  className={`rounded-xl bg-white dark:bg-[#232421] border p-4 flex flex-col sm:flex-row gap-4 text-xs ${
                    isSelected
                      ? 'border-[#2F5E4E] ring-2 ring-[#2F5E4E]/25'
                      : 'border-[#1E1F1C]/10 dark:border-white/10'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => toggleSelect(item.id)}
                    className="self-start mt-0.5 text-[#6E6C66] cursor-pointer shrink-0"
                    aria-label="Select item"
                  >
                    {isSelected ? <CheckSquare className="w-4 h-4 text-[#2F5E4E]" /> : <Square className="w-4 h-4" />}
                  </button>

                  {displayBlob && (
                    <div className="w-full sm:w-32 h-28 rounded-lg overflow-hidden bg-[#EFECE5] dark:bg-[#171816] shrink-0">
                      <RefImagePreview
                        blob={displayBlob}
                        alt={item.title || r.unnamedRef}
                        className="w-full h-full object-cover"
                      />
                    </div>
                  )}

                  <div className="flex-1 min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        <h3 className="text-sm font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] break-words">
                          {item.title || r.unnamedRef}
                        </h3>
                        <span className="px-2 py-0.5 rounded bg-[#EFECE5] dark:bg-[#2A2C29] text-[10.5px]">
                          {r.refTypes[item.referenceType]}
                        </span>
                        {item.category && (
                          <span className="px-2 py-0.5 rounded bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/10 dark:border-white/10 text-[10.5px]">
                            {item.category}
                          </span>
                        )}
                        {item.folderName && (
                          <span className="px-2 py-0.5 rounded bg-[#EFECE5]/70 dark:bg-[#2A2C29] text-[10.5px] inline-flex items-center gap-1">
                            <Folder className="w-3 h-3" />
                            {item.folderName}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5">
                        {activeTab === 'active' ? (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setTagDraft('');
                                setEditingRecord({ ...item });
                              }}
                              className="px-2.5 py-1 rounded bg-[#EFECE5] dark:bg-[#2A2C29] text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#E5E0D5] cursor-pointer"
                            >
                              {r.editBtn}
                            </button>
                            {item.sourceUrl && (
                              <button
                                type="button"
                                disabled={Boolean(checkingLinkIds[item.id]) || !isOnline}
                                onClick={() => void handleCheckSingleLink(item)}
                                className="px-2.5 py-1 rounded bg-[#EFECE5] dark:bg-[#2A2C29] text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#E5E0D5] disabled:opacity-45 cursor-pointer"
                              >
                                {checkingLinkIds[item.id] ? '...' : r.checkLinkBtn}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setDeleteMode('trash');
                                setPendingDeleteIds([item.id]);
                              }}
                              className="p-1 text-[#7A7770] hover:text-red-700 dark:hover:text-red-400 cursor-pointer"
                              aria-label={r.deleteBtn}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => void handleRestoreSelected([item.id])}
                              className="px-2.5 py-1 rounded bg-[#2F5E4E] text-white cursor-pointer"
                            >
                              {b.restoreSelected}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setDeleteMode('permanent');
                                setPendingDeleteIds([item.id]);
                              }}
                              className="px-2.5 py-1 rounded bg-red-700 text-white cursor-pointer"
                            >
                              {b.permanentDeleteSelected}
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="text-[11.5px] text-[#5D5B55] dark:text-[#A8A49B] font-tabular">
                      {item.creator || r.unknownCreator}
                      {item.publisherOrPlatform ? ` · ${item.publisherOrPlatform}` : ''}
                      {item.publicationDate ? ` · ${item.publicationDate}` : ''} ·{' '}
                      {formatRelativeOrDate(item.dateAdded, language)}
                    </div>

                    {item.sourceUrl && (
                      <div className="flex items-center gap-1.5 min-w-0">
                        <Globe className="w-3.5 h-3.5 shrink-0 text-[#6E6C66]" />
                        <a
                          href={item.sourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="truncate text-[#2F5E4E] dark:text-[#78C4A8] hover:underline"
                        >
                          {item.sourceUrl}
                        </a>
                        {renderLinkStatusBadge(item.linkStatus)}
                      </div>
                    )}

                    {(item.notes || item.rightsNotes) && (
                      <p className="text-[#4F4D47] dark:text-[#C2BEB5] break-words">
                        {[item.notes, item.rightsNotes].filter(Boolean).join(' — ')}
                      </p>
                    )}

                    {renderWorkspaceLinks(item)}
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {/* Pagination Controls */}
        {filteredReferences.length > PAGE_SIZE && (
          <div className="max-w-6xl mx-auto mt-6 flex items-center justify-center gap-3 text-xs">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>{b.pagePrev}</span>
            </button>
            <span className="text-[#6E6C66] dark:text-[#9D9A93] font-tabular">
              {b.pageInfo(safePage, totalPages, filteredReferences.length)}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 disabled:opacity-40 cursor-pointer"
            >
              <span>{b.pageNext}</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Bulk Image Upload Modal */}
      {showBulkImageModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-3 sm:p-4">
          <div className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 shadow-xl text-xs overflow-hidden">
            <input
              ref={bulkFileInputRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => {
                void addFilesToBulkQueue(e.target.files);
                e.target.value = '';
              }}
            />

            <div className="px-5 py-4 border-b border-[#1E1F1C]/10 dark:border-white/10 flex items-center justify-between shrink-0">
              <div>
                <h3 className="text-base font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                  {b.bulkUploadTitle}
                </h3>
                <p className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93] mt-0.5">
                  {b.bulkUploadHint}
                </p>
              </div>
              <button
                type="button"
                disabled={bulkProgress?.status === 'importing'}
                onClick={() => setShowBulkImageModal(false)}
                className="p-1 text-[#6E6C66] hover:text-[#1E1F1C] dark:hover:text-white disabled:opacity-40 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 flex-1">
              {/* Drop Zone */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setBulkDragActive(true);
                }}
                onDragLeave={() => setBulkDragActive(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setBulkDragActive(false);
                  void addFilesToBulkQueue(e.dataTransfer.files);
                }}
                onClick={() => bulkFileInputRef.current?.click()}
                className={`rounded-xl border-2 border-dashed p-6 text-center cursor-pointer transition-colors ${
                  bulkDragActive
                    ? 'border-[#2F5E4E] bg-[#EBF2EF]/70 dark:bg-[#22352E]/50'
                    : 'border-[#1E1F1C]/18 dark:border-white/18 bg-[#FAF9F5] dark:bg-[#171816] hover:border-[#2F5E4E]'
                }`}
              >
                <ImagePlus className="w-7 h-7 mx-auto text-[#2F5E4E] dark:text-[#78C4A8] mb-2" />
                <div className="font-medium text-[#1E1F1C] dark:text-[#ECEAE4]">
                  {b.dropZoneTitle}
                </div>
                <div className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93] mt-1">
                  {b.dropZoneSubtitle}
                </div>
              </div>

              {storageHealth?.isLowSpace && quotaPct !== null && (
                <div className="rounded-lg bg-amber-50 dark:bg-amber-950/45 border border-amber-300 dark:border-amber-800 px-3 py-2 text-amber-900 dark:text-amber-200 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{b.quotaWarningBody(String(quotaPct))}</span>
                </div>
              )}

              {/* Defaults */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[11px] text-[#6E6C66] dark:text-[#9D9A93] mb-1">
                    {b.defaultCategoryLabel}
                  </label>
                  <input
                    type="text"
                    value={bulkDefaultCategory}
                    onChange={(e) => setBulkDefaultCategory(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[#6E6C66] dark:text-[#9D9A93] mb-1">
                    {b.defaultFolderLabel}
                  </label>
                  <input
                    type="text"
                    value={bulkDefaultFolder}
                    onChange={(e) => setBulkDefaultFolder(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[#6E6C66] dark:text-[#9D9A93] mb-1">
                    {b.defaultTagsLabel}
                  </label>
                  <input
                    type="text"
                    value={bulkDefaultTags}
                    onChange={(e) => setBulkDefaultTags(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4]"
                  />
                </div>
              </div>

              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={bulkSkipDuplicates}
                  onChange={(e) => setBulkSkipDuplicates(e.target.checked)}
                  className="accent-[#2F5E4E]"
                />
                <span className="text-[#1E1F1C] dark:text-[#ECEAE4]">{b.skipDuplicatesLabel}</span>
              </label>

              {/* Queue Summary & Preview List (capped visual render at 120 rows for responsiveness) */}
              {bulkQueue.length > 0 && (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <span className="font-medium text-[#1E1F1C] dark:text-[#ECEAE4]">
                      {b.pendingCount(bulkQueue.length)} · {b.quotaEstimateNote(bulkStats.mb)}
                    </span>
                    <div className="flex items-center gap-2">
                      {bulkScanning ? (
                        <span className="text-[#6E6C66]">{b.scanningDuplicates}</span>
                      ) : (
                        <span className="text-[#6E6C66] dark:text-[#9D9A93]">
                          {b.duplicateSummary(bulkStats.dups, bulkStats.unique)}
                        </span>
                      )}
                      <button
                        type="button"
                        disabled={bulkProgress?.status === 'importing'}
                        onClick={() => bulkFileInputRef.current?.click()}
                        className="text-[#2F5E4E] dark:text-[#78C4A8] hover:underline cursor-pointer"
                      >
                        {b.addMoreFiles}
                      </button>
                    </div>
                  </div>

                  <div className="max-h-48 overflow-y-auto rounded-lg border border-[#1E1F1C]/10 dark:border-white/10 divide-y divide-[#1E1F1C]/6 dark:divide-white/6">
                    {bulkQueue.slice(0, 120).map((it) => (
                      <div key={it.queueId} className="px-3 py-1.5 flex items-center gap-2 text-[11px]">
                        <span className="truncate flex-1 text-[#1E1F1C] dark:text-[#ECEAE4]">
                          {it.fileName}
                        </span>
                        <span className="text-[#7A7770] font-tabular shrink-0">
                          {(it.size / 1024).toFixed(0)} KB
                        </span>
                        {it.status === 'duplicate' && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-200 shrink-0">
                            {b.duplicateBadge}
                          </span>
                        )}
                        {it.status === 'done' && (
                          <Check className="w-3.5 h-3.5 text-[#2F5E4E] shrink-0" />
                        )}
                        {it.status === 'error' && (
                          <span className="text-red-600 shrink-0" title={it.errorMessage}>
                            !
                          </span>
                        )}
                        {bulkProgress?.status !== 'importing' && (
                          <button
                            type="button"
                            onClick={() =>
                              setBulkQueue((prev) => prev.filter((x) => x.queueId !== it.queueId))
                            }
                            className="text-[#7A7770] hover:text-red-600 cursor-pointer shrink-0"
                            aria-label={b.removeFile}
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                    {bulkQueue.length > 120 && (
                      <div className="px-3 py-1.5 text-[11px] text-[#6E6C66] text-center">
                        … +{bulkQueue.length - 120} more queued files
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Live Progress & Failed Summary */}
              {bulkProgress && (
                <div className="rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/10 dark:border-white/10 p-3 space-y-2">
                  <div className="flex items-center justify-between text-[11.5px] font-medium">
                    <span>
                      {bulkProgress.status === 'importing'
                        ? b.importingProgress(bulkProgress.processed, bulkProgress.total)
                        : b.importSummaryTitle}
                    </span>
                    <span className="font-tabular">
                      {Math.round((bulkProgress.processed / Math.max(1, bulkProgress.total)) * 100)}%
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-[#E5E0D5] dark:bg-[#2A2C29] overflow-hidden">
                    <div
                      className="h-full bg-[#2F5E4E] transition-all"
                      style={{
                        width: `${Math.round((bulkProgress.processed / Math.max(1, bulkProgress.total)) * 100)}%`,
                      }}
                    />
                  </div>
                  <div className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93]">
                    {b.importSummaryBody(
                      bulkProgress.succeeded,
                      bulkProgress.skipped,
                      bulkProgress.failed
                    )}
                    {bulkProgress.currentFileName ? ` · ${bulkProgress.currentFileName}` : ''}
                  </div>
                  {bulkProgress.failedFiles.length > 0 && (
                    <div className="pt-1 border-t border-[#1E1F1C]/8 dark:border-white/8">
                      <div className="text-[11px] font-medium text-red-700 dark:text-red-400 mb-1">
                        {b.failedFilesHeading} ({bulkProgress.failedFiles.length})
                      </div>
                      <div className="max-h-24 overflow-y-auto space-y-0.5 text-[10.5px] text-red-700 dark:text-red-300">
                        {bulkProgress.failedFiles.map((f, i) => (
                          <div key={i}>
                            {f.fileName}: {f.reason}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="px-5 py-3 border-t border-[#1E1F1C]/10 dark:border-white/10 flex justify-end gap-2 shrink-0">
              {bulkProgress?.status === 'importing' ? (
                <button
                  type="button"
                  onClick={() => bulkAbortRef.current?.abort()}
                  className="px-3.5 py-1.5 rounded-md bg-red-700 hover:bg-red-800 text-white font-medium cursor-pointer"
                >
                  {b.cancelImport}
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setShowBulkImageModal(false);
                      if (bulkProgress?.status === 'completed') setBulkQueue([]);
                    }}
                    className="px-3.5 py-1.5 rounded-md bg-[#EFECE5] dark:bg-[#2A2C29] text-[#1E1F1C] dark:text-[#ECEAE4] cursor-pointer"
                  >
                    {r.cancelBtn}
                  </button>
                  <button
                    type="button"
                    disabled={bulkQueue.length === 0}
                    onClick={() => void handleStartBulkImageImport()}
                    className="px-4 py-1.5 rounded-md bg-[#2F5E4E] hover:bg-[#264D40] text-white font-medium disabled:opacity-40 cursor-pointer"
                  >
                    {b.startImport(bulkQueue.length)}
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Scoped Export Modal */}
      {showExportModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 p-5 space-y-4 shadow-xl text-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                {b.exportModalTitle}
              </h3>
              <button
                type="button"
                onClick={() => setShowExportModal(false)}
                className="p-1 text-[#6E6C66] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <div className="font-medium text-[#1E1F1C] dark:text-[#ECEAE4]">{b.exportScopeLabel}</div>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  checked={exportScope === 'all'}
                  onChange={() => setExportScope('all')}
                  className="accent-[#2F5E4E]"
                />
                <span>{b.exportScopeAll(activeReferences.length)}</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  checked={exportScope === 'filtered'}
                  onChange={() => setExportScope('filtered')}
                  className="accent-[#2F5E4E]"
                />
                <span>{b.exportScopeFiltered(filteredReferences.length)}</span>
              </label>
              {selectedIds.size > 0 && (
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="radio"
                    checked={exportScope === 'selected'}
                    onChange={() => setExportScope('selected')}
                    className="accent-[#2F5E4E]"
                  />
                  <span>{b.exportScopeSelected(selectedIds.size)}</span>
                </label>
              )}
            </div>

            <div className="space-y-2">
              <div className="font-medium text-[#1E1F1C] dark:text-[#ECEAE4]">{b.exportFormatLabel}</div>
              {(
                [
                  ['zip', b.exportFormatZip, b.exportFormatZipHint],
                  ['json', b.exportFormatJson, b.exportFormatJsonHint],
                  ['csv', b.exportFormatCsv, b.exportFormatCsvHint],
                  ['md', b.exportFormatMd, b.exportFormatMdHint],
                ] as const
              ).map(([fmt, label, hint]) => (
                <label
                  key={fmt}
                  className={`flex items-start gap-2 p-2.5 rounded-lg border cursor-pointer ${
                    exportFormat === fmt
                      ? 'border-[#2F5E4E] bg-[#EBF2EF]/50 dark:bg-[#22352E]/40'
                      : 'border-[#1E1F1C]/10 dark:border-white/10'
                  }`}
                >
                  <input
                    type="radio"
                    checked={exportFormat === fmt}
                    onChange={() => setExportFormat(fmt)}
                    className="mt-0.5 accent-[#2F5E4E]"
                  />
                  <div>
                    <div className="font-medium text-[#1E1F1C] dark:text-[#ECEAE4]">{label}</div>
                    <div className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93]">{hint}</div>
                  </div>
                </label>
              ))}
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowExportModal(false)}
                className="px-3.5 py-1.5 rounded-md bg-[#EFECE5] dark:bg-[#2A2C29] cursor-pointer"
              >
                {r.cancelBtn}
              </button>
              <button
                type="button"
                disabled={isExporting}
                onClick={() => void handleRunScopedExport()}
                className="px-4 py-1.5 rounded-md bg-[#2F5E4E] hover:bg-[#264D40] text-white font-medium disabled:opacity-45 cursor-pointer"
              >
                {isExporting ? '...' : b.exportStartBtn}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Clear Selected Metadata Confirmation Modal */}
      {showClearMetaModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 p-5 space-y-4 shadow-xl text-xs">
            <h3 className="text-base font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
              {b.bulkClearConfirmTitle}
            </h3>
            <p className="text-[#6E6C66] dark:text-[#9D9A93]">
              {b.bulkClearConfirmBody(selectedIds.size)}
            </p>
            <div className="space-y-1.5">
              {(
                [
                  ['tags', b.bulkClearFieldTags],
                  ['category', b.bulkClearFieldCategory],
                  ['folderName', b.bulkClearFieldFolder],
                  ['notes', b.bulkClearFieldNotes],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={clearMetaFields[key]}
                    onChange={(e) =>
                      setClearMetaFields((prev) => ({ ...prev, [key]: e.target.checked }))
                    }
                    className="accent-[#2F5E4E]"
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowClearMetaModal(false)}
                className="px-3 py-1.5 rounded-md bg-[#EFECE5] dark:bg-[#2A2C29] cursor-pointer"
              >
                {r.cancelBtn}
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmClearMetadata()}
                className="px-3.5 py-1.5 rounded-md bg-amber-700 hover:bg-amber-800 text-white font-medium cursor-pointer"
              >
                {b.confirmDeleteBtn}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Two-Mode Safe Delete Modal */}
      {pendingDeleteIds && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 p-5 space-y-4 shadow-xl text-xs">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-5 h-5 text-red-700 dark:text-red-400 shrink-0 mt-0.5" />
              <div>
                <h3 className="text-sm font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                  {b.deleteModalTitle(pendingDeleteIds.length)}
                </h3>
                {sharedAssetCountForPendingDelete > 0 && (
                  <p className="mt-1 text-[11px] text-amber-800 dark:text-amber-300">
                    {b.sharedAssetWarning(sharedAssetCountForPendingDelete)}
                  </p>
                )}
              </div>
            </div>

            <div className="space-y-2">
              {activeTab === 'active' && (
                <>
                  <label className="flex items-start gap-2 p-2.5 rounded-lg border border-[#1E1F1C]/12 dark:border-white/12 cursor-pointer">
                    <input
                      type="radio"
                      checked={deleteMode === 'trash'}
                      onChange={() => setDeleteMode('trash')}
                      className="mt-0.5 accent-[#2F5E4E]"
                    />
                    <div>
                      <div className="font-medium text-[#1E1F1C] dark:text-[#ECEAE4]">{b.deleteMoveToTrash}</div>
                      <div className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93]">{b.deleteMoveToTrashHint}</div>
                    </div>
                  </label>
                  <label className="flex items-start gap-2 p-2.5 rounded-lg border border-[#1E1F1C]/12 dark:border-white/12 cursor-pointer">
                    <input
                      type="radio"
                      checked={deleteMode === 'keep_file'}
                      onChange={() => setDeleteMode('keep_file')}
                      className="mt-0.5 accent-[#2F5E4E]"
                    />
                    <div>
                      <div className="font-medium text-[#1E1F1C] dark:text-[#ECEAE4]">{b.deleteKeepFile}</div>
                      <div className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93]">{b.deleteKeepFileHint}</div>
                    </div>
                  </label>
                </>
              )}
              <label className="flex items-start gap-2 p-2.5 rounded-lg border border-red-200 dark:border-red-900/60 cursor-pointer">
                <input
                  type="radio"
                  checked={deleteMode === 'permanent'}
                  onChange={() => setDeleteMode('permanent')}
                  className="mt-0.5 accent-red-700"
                />
                <div>
                  <div className="font-medium text-red-800 dark:text-red-300">{b.deletePermanent}</div>
                  <div className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93]">{b.deletePermanentHint}</div>
                </div>
              </label>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingDeleteIds(null)}
                className="px-3 py-1.5 rounded-md bg-[#EFECE5] dark:bg-[#2A2C29] cursor-pointer"
              >
                {r.cancelBtn}
              </button>
              <button
                type="button"
                onClick={() => void executePendingDelete()}
                className={`px-3.5 py-1.5 rounded-md text-white font-medium cursor-pointer ${
                  deleteMode === 'permanent' ? 'bg-red-700 hover:bg-red-800' : 'bg-[#2F5E4E] hover:bg-[#264D40]'
                }`}
              >
                {b.confirmDeleteBtn}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Empty Trash Confirmation */}
      {showEmptyTrashConfirm && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 p-5 space-y-4 shadow-xl text-xs">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
              <div className="text-sm font-medium text-[#1E1F1C] dark:text-[#ECEAE4]">
                {b.emptyTrashConfirm(trashedReferences.length)}
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowEmptyTrashConfirm(false)}
                className="px-3 py-1.5 rounded-md bg-[#EFECE5] dark:bg-[#2A2C29] cursor-pointer"
              >
                {r.cancelBtn}
              </button>
              <button
                type="button"
                onClick={() => void handleEmptyTrash()}
                className="px-3.5 py-1.5 rounded-md bg-red-700 hover:bg-red-800 text-white font-medium cursor-pointer"
              >
                {b.emptyTrashBtn}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Reference Modal */}
      {editingRecord && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-3 sm:p-4">
          <div className="w-full max-w-3xl max-h-[92vh] overflow-y-auto rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 p-5 space-y-4 shadow-xl text-xs">
            <input
              ref={modalImageInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  setEditingRecord((prev) =>
                    prev
                      ? {
                          ...prev,
                          imageBlob: file,
                          imageFileName: file.name,
                          imageMimeType: file.type || 'image/png',
                          fileSize: file.size,
                          assetId: undefined,
                        }
                      : null
                  );
                }
                e.target.value = '';
              }}
            />

            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                {references.some((x) => x.id === editingRecord.id)
                  ? r.modalEditTitle
                  : r.modalCreateTitle}
              </h3>
              <button
                type="button"
                onClick={() => setEditingRecord(null)}
                className="p-1 text-[#6E6C66] hover:text-[#1E1F1C] dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-[#6E6C66] dark:text-[#9D9A93] mb-1">
                  {r.fieldTitle}
                </label>
                <input
                  type="text"
                  value={editingRecord.title}
                  onChange={(e) => setEditingRecord({ ...editingRecord, title: e.target.value })}
                  placeholder={r.fieldTitlePlaceholder}
                  className="w-full px-2.5 py-1.5 rounded bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4]"
                />
              </div>

              <div>
                <label className="block text-[11px] text-[#6E6C66] dark:text-[#9D9A93] mb-1">
                  {r.fieldSourceUrl}
                </label>
                <input
                  type="text"
                  value={editingRecord.sourceUrl}
                  onChange={(e) => setEditingRecord({ ...editingRecord, sourceUrl: e.target.value })}
                  placeholder={r.fieldSourceUrlPlaceholder}
                  className="w-full px-2.5 py-1.5 rounded bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4]"
                />
              </div>

              <div>
                <label className="block text-[11px] text-[#6E6C66] dark:text-[#9D9A93] mb-1">
                  {r.fieldCreator}
                </label>
                <input
                  type="text"
                  value={editingRecord.creator}
                  onChange={(e) => setEditingRecord({ ...editingRecord, creator: e.target.value })}
                  placeholder={r.fieldCreatorPlaceholder}
                  className="w-full px-2.5 py-1.5 rounded bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4]"
                />
              </div>

              <div>
                <label className="block text-[11px] text-[#6E6C66] dark:text-[#9D9A93] mb-1">
                  {r.fieldPublisher}
                </label>
                <input
                  type="text"
                  value={editingRecord.publisherOrPlatform}
                  onChange={(e) => setEditingRecord({ ...editingRecord, publisherOrPlatform: e.target.value })}
                  placeholder={r.fieldPublisherPlaceholder}
                  className="w-full px-2.5 py-1.5 rounded bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4]"
                />
              </div>

              <div>
                <label className="block text-[11px] text-[#6E6C66] dark:text-[#9D9A93] mb-1">
                  {r.fieldPubDate}
                </label>
                <input
                  type="text"
                  value={editingRecord.publicationDate}
                  onChange={(e) => setEditingRecord({ ...editingRecord, publicationDate: e.target.value })}
                  placeholder={r.fieldPubDatePlaceholder}
                  className="w-full px-2.5 py-1.5 rounded bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4]"
                />
              </div>

              <div>
                <label className="block text-[11px] text-[#6E6C66] dark:text-[#9D9A93] mb-1">
                  {b.fieldFolder}
                </label>
                <input
                  type="text"
                  value={editingRecord.folderName ?? ''}
                  onChange={(e) =>
                    setEditingRecord({
                      ...editingRecord,
                      folderName: e.target.value || undefined,
                    })
                  }
                  placeholder={b.fieldFolderPlaceholder}
                  className="w-full px-2.5 py-1.5 rounded bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4]"
                />
              </div>

              <div className="grid grid-cols-2 gap-2 sm:col-span-2">
                <div>
                  <label className="block text-[11px] text-[#6E6C66] dark:text-[#9D9A93] mb-1">
                    {r.fieldCategory}
                  </label>
                  <input
                    type="text"
                    value={editingRecord.category}
                    onChange={(e) => setEditingRecord({ ...editingRecord, category: e.target.value })}
                    placeholder={r.fieldCategoryPlaceholder}
                    className="w-full px-2.5 py-1.5 rounded bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[#6E6C66] dark:text-[#9D9A93] mb-1">
                    {r.fieldType}
                  </label>
                  <select
                    value={editingRecord.referenceType}
                    onChange={(e) =>
                      setEditingRecord({
                        ...editingRecord,
                        referenceType: e.target.value as ReferenceType,
                      })
                    }
                    className="w-full px-2.5 py-1.5 rounded bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4]"
                  >
                    {(Object.keys(r.refTypes) as ReferenceType[]).map((key) => (
                      <option key={key} value={key}>{r.refTypes[key]}</option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {/* Preview Image Upload */}
            {(() => {
              const editBlob = getReferenceDisplayBlob(
                editingRecord,
                editingRecord.assetId ? assetById.get(editingRecord.assetId) : undefined,
                true
              );
              return (
                <div className="rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/8 dark:border-white/10 p-3 flex flex-wrap items-center gap-3">
                  {editBlob && (
                    <RefImagePreview
                      blob={editBlob}
                      alt={editingRecord.title || r.unnamedRef}
                      className="w-20 h-16 object-cover rounded border border-[#1E1F1C]/10"
                    />
                  )}
                  <div className="flex-1 min-w-[160px]">
                    <div className="text-[11px] font-medium text-[#1E1F1C] dark:text-[#ECEAE4] mb-1">
                      {r.fieldImage}
                      {editingRecord.imageFileName ? ` · ${editingRecord.imageFileName}` : ''}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => modalImageInputRef.current?.click()}
                        className="px-2.5 py-1 rounded bg-white dark:bg-[#232421] border border-[#1E1F1C]/15 dark:border-white/15 cursor-pointer"
                      >
                        {r.uploadImageBtn}
                      </button>
                      {editBlob && (
                        <button
                          type="button"
                          onClick={() =>
                            setEditingRecord({
                              ...editingRecord,
                              imageBlob: undefined,
                              assetId: undefined,
                              imageFileName: undefined,
                              imageMimeType: undefined,
                            })
                          }
                          className="px-2.5 py-1 rounded text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                        >
                          {r.removeImageBtn}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* Custom Tags */}
            <div>
              <label className="block text-[11px] text-[#6E6C66] dark:text-[#9D9A93] mb-1">
                {r.fieldTags}
              </label>
              <div className="flex flex-wrap gap-1.5 mb-2">
                {editingRecord.tags.map((tg) => (
                  <span
                    key={tg}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#EFECE5] dark:bg-[#2A2C29] text-[#1E1F1C] dark:text-[#ECEAE4]"
                  >
                    <Tag className="w-3 h-3" />
                    <span>{tg}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setEditingRecord({
                          ...editingRecord,
                          tags: editingRecord.tags.filter((x) => x !== tg),
                        })
                      }
                      className="hover:text-red-600 cursor-pointer"
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={tagDraft}
                  onChange={(e) => setTagDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      const clean = tagDraft.trim();
                      if (clean && !editingRecord.tags.includes(clean)) {
                        setEditingRecord({
                          ...editingRecord,
                          tags: [...editingRecord.tags, clean],
                        });
                        setTagDraft('');
                      }
                    }
                  }}
                  placeholder={r.fieldTagsPlaceholder}
                  className="flex-1 px-2.5 py-1.5 rounded bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4]"
                />
                <button
                  type="button"
                  onClick={() => {
                    const clean = tagDraft.trim();
                    if (clean && !editingRecord.tags.includes(clean)) {
                      setEditingRecord({
                        ...editingRecord,
                        tags: [...editingRecord.tags, clean],
                      });
                      setTagDraft('');
                    }
                  }}
                  className="px-3 py-1.5 rounded bg-[#EFECE5] dark:bg-[#2A2C29] cursor-pointer"
                >
                  {r.addTagBtn}
                </button>
              </div>
            </div>

            {/* Personal Notes */}
            <div>
              <label className="block text-[11px] text-[#6E6C66] dark:text-[#9D9A93] mb-1">
                {r.fieldNotes}
              </label>
              <textarea
                rows={3}
                value={editingRecord.notes}
                onChange={(e) => setEditingRecord({ ...editingRecord, notes: e.target.value })}
                placeholder={r.fieldNotesPlaceholder}
                className="w-full px-2.5 py-2 rounded bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4]"
              />
            </div>

            {/* Rights Section */}
            <div className="rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/8 dark:border-white/10 p-3.5 space-y-3">
              <div className="font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                {r.rightsSectionTitle}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                <div>
                  <label className="block text-[11px] text-[#6E6C66] dark:text-[#9D9A93] mb-1">
                    {r.fieldCopyright}
                  </label>
                  <select
                    value={editingRecord.copyrightStatus}
                    onChange={(e) =>
                      setEditingRecord({
                        ...editingRecord,
                        copyrightStatus: e.target.value as ReferenceCopyrightStatus,
                      })
                    }
                    className="w-full px-2 py-1.5 rounded bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4]"
                  >
                    {(Object.keys(r.copyrightStatuses) as ReferenceCopyrightStatus[]).map((key) => (
                      <option key={key} value={key}>{r.copyrightStatuses[key]}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-[#6E6C66] dark:text-[#9D9A93] mb-1">
                    {r.fieldUsagePermission}
                  </label>
                  <select
                    value={editingRecord.usagePermission}
                    onChange={(e) =>
                      setEditingRecord({
                        ...editingRecord,
                        usagePermission: e.target.value as ReferenceUsagePermission,
                      })
                    }
                    className="w-full px-2 py-1.5 rounded bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4]"
                  >
                    {(Object.keys(r.usagePermissions) as ReferenceUsagePermission[]).map((key) => (
                      <option key={key} value={key}>{r.usagePermissions[key]}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-[#6E6C66] dark:text-[#9D9A93] mb-1">
                    {r.fieldCommercialUse}
                  </label>
                  <select
                    value={editingRecord.commercialUse}
                    onChange={(e) =>
                      setEditingRecord({
                        ...editingRecord,
                        commercialUse: e.target.value as ReferenceCommercialUse,
                      })
                    }
                    className="w-full px-2 py-1.5 rounded bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4]"
                  >
                    {(Object.keys(r.commercialUses) as ReferenceCommercialUse[]).map((key) => (
                      <option key={key} value={key}>{r.commercialUses[key]}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-[#6E6C66] dark:text-[#9D9A93] mb-1">
                    {r.fieldAttribution}
                  </label>
                  <select
                    value={editingRecord.attribution}
                    onChange={(e) =>
                      setEditingRecord({
                        ...editingRecord,
                        attribution: e.target.value as ReferenceAttributionRequirement,
                      })
                    }
                    className="w-full px-2 py-1.5 rounded bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4]"
                  >
                    {(Object.keys(r.attributions) as ReferenceAttributionRequirement[]).map((key) => (
                      <option key={key} value={key}>{r.attributions[key]}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-[11px] text-[#6E6C66] dark:text-[#9D9A93] mb-1">
                  {r.fieldRightsNotes}
                </label>
                <input
                  type="text"
                  value={editingRecord.rightsNotes}
                  onChange={(e) => setEditingRecord({ ...editingRecord, rightsNotes: e.target.value })}
                  placeholder={r.fieldRightsNotesPlaceholder}
                  className="w-full px-2.5 py-1.5 rounded bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4]"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setEditingRecord(null)}
                className="px-3.5 py-1.5 rounded-md bg-[#EFECE5] dark:bg-[#2A2C29] text-[#1E1F1C] dark:text-[#ECEAE4] cursor-pointer"
              >
                {r.cancelBtn}
              </button>
              <button
                type="button"
                onClick={() => {
                  const toSave: SourceReferenceRecord = {
                    ...editingRecord,
                    updatedAt: Date.now(),
                  };
                  setEditingRecord(null);
                  void onSaveReference(toSave);
                }}
                className="px-4 py-1.5 rounded-md bg-[#2F5E4E] hover:bg-[#264D40] text-white font-medium cursor-pointer"
              >
                {r.saveRefBtn}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Batch URL / List Import Modal */}
      {showBatchModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-xl rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 p-5 space-y-4 shadow-xl text-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                {r.batchModalTitle}
              </h3>
              <button
                type="button"
                onClick={() => setShowBatchModal(false)}
                className="p-1 text-[#6E6C66] hover:text-[#1E1F1C] dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-[#6E6C66] dark:text-[#9D9A93] leading-relaxed">
              {r.batchModalDesc}
            </p>
            <div>
              <label className="block text-[11px] text-[#6E6C66] dark:text-[#9D9A93] mb-1">
                {r.batchDefaultCategoryLabel}
              </label>
              <input
                type="text"
                value={batchDefaultCategory}
                onChange={(e) => setBatchDefaultCategory(e.target.value)}
                placeholder={r.fieldCategoryPlaceholder}
                className="w-full px-2.5 py-1.5 rounded bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4]"
              />
            </div>
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93]">
                  {r.batchInputLabel}
                </label>
                <button
                  type="button"
                  onClick={() => batchFileRef.current?.click()}
                  className="text-[11px] text-[#2F5E4E] dark:text-[#78C4A8] hover:underline cursor-pointer"
                >
                  {r.batchUploadFileBtn}
                </button>
              </div>
              <textarea
                rows={7}
                value={batchRawText}
                onChange={(e) => setBatchRawText(e.target.value)}
                placeholder={r.batchInputPlaceholder}
                className="w-full px-3 py-2 rounded bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4] font-mono text-[11.5px]"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowBatchModal(false)}
                className="px-3.5 py-1.5 rounded-md bg-[#EFECE5] dark:bg-[#2A2C29] text-[#1E1F1C] dark:text-[#ECEAE4] cursor-pointer"
              >
                {r.cancelBtn}
              </button>
              <button
                type="button"
                disabled={!batchRawText.trim()}
                onClick={() => void handleRunBatchImport()}
                className="px-4 py-1.5 rounded-md bg-[#2F5E4E] hover:bg-[#264D40] text-white font-medium disabled:opacity-45 cursor-pointer"
              >
                {r.batchImportRunBtn}
              </button>
            </div>
          </div>
        </div>
      )}

      {showBulkWizard && (
        <BulkImportModal
          open={showBulkWizard}
          defaultDestination="source_reference_tracker"
          sourceReferences={references}
          researchRecords={researchRecords}
          referenceAssets={referenceAssets}
          onReadExistingPersisted={onReadPersistedMigrationState}
          onSaveSourceReferencesBatch={async (records) => {
            if (onSaveReferencesBatch) {
              await onSaveReferencesBatch(records);
            } else {
              for (const rec of records) {
                await onSaveReference(rec);
              }
            }
          }}
          onSaveResearchRecordsBatch={async (records) => {
            if (!onSaveResearchRecordsBatch) {
              throw new Error('Research Library save handler is not connected.');
            }
            await onSaveResearchRecordsBatch(records);
          }}
          onSaveReferenceAsset={async (asset) => {
            if (!onSaveReferenceAsset) {
              throw new Error('Reference asset save handler is not connected.');
            }
            await onSaveReferenceAsset(asset);
          }}
          onSaveReferenceAssetsBatch={onSaveReferenceAssetsBatch}
          onClose={() => setShowBulkWizard(false)}
        />
      )}

      {showMigrationModal && (
        <WorkspaceMigrationModal
          open={showMigrationModal}
          defaultDirection="tracker_to_research"
          workspaceMode={workspaceMode}
          sourceReferences={references}
          researchRecords={researchRecords}
          referenceAssets={referenceAssets}
          selectedSourceIds={Array.from(selectedIds)}
          filteredSourceIds={filteredReferences.map((item) => item.id)}
          migrationBatches={migrationBatches}
          onSaveSourceReferencesBatch={async (records) => {
            if (onSaveReferencesBatch) {
              await onSaveReferencesBatch(records);
            } else {
              for (const rec of records) await onSaveReference(rec);
            }
          }}
          onDeleteSourceReferencesBatch={async (ids) => {
            if (onDeleteReferencesBatch) {
              await onDeleteReferencesBatch(ids);
            } else {
              for (const id of ids) await onDeleteReference(id);
            }
          }}
          onSaveResearchRecordsBatch={async (records) => {
            if (!onSaveResearchRecordsBatch) {
              throw new Error('Research Library save handler is not connected.');
            }
            await onSaveResearchRecordsBatch(records);
          }}
          onDeleteResearchRecordsBatch={async (ids) => {
            if (!onDeleteResearchRecordsBatch) {
              throw new Error('Research Library delete handler is not connected.');
            }
            await onDeleteResearchRecordsBatch(ids);
          }}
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
