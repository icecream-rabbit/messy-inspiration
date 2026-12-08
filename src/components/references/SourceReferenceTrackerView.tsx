import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  Check,
  ExternalLink,
  Globe,
  ImagePlus,
  LayoutGrid,
  List,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  Tag,
  Trash2,
  Upload,
  WifiOff,
  X,
} from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext';
import {
  CanvasItem,
  CreativeCanvasDoc,
  ReferenceAttributionRequirement,
  ReferenceCommercialUse,
  ReferenceCopyrightStatus,
  ReferenceLinkStatus,
  ReferenceType,
  ReferenceUsagePermission,
  SourceReferenceRecord,
} from '../../types/models';
import {
  checkSourceUrlAvailability,
  createBlankReferenceRecord,
  exportReferencesToCsv,
  exportReferencesToJson,
  parseBatchReferenceInput,
} from '../../utils/referenceUtils';
import { formatRelativeOrDate } from '../../utils/formatters';

interface SourceReferenceTrackerViewProps {
  references: SourceReferenceRecord[];
  canvasItems: CanvasItem[];
  creativeCanvases: CreativeCanvasDoc[];
  isOnline: boolean;
  onSaveReference: (record: SourceReferenceRecord) => Promise<void>;
  onDeleteReference: (id: string) => Promise<void>;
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
  return <img src={url} alt={alt} className={className} />;
};

export const SourceReferenceTrackerView: React.FC<
  SourceReferenceTrackerViewProps
> = ({
  references,
  canvasItems,
  creativeCanvases,
  isOnline,
  onSaveReference,
  onDeleteReference,
  onJumpToMessyItem,
  onJumpToCreativeCanvas,
}) => {
  const { language, t } = useI18n();
  const r = t.references;

  const [viewMode, setViewMode] = useState<'gallery' | 'list'>('gallery');
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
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

  // Editor modal state
  const [editingRecord, setEditingRecord] = useState<SourceReferenceRecord | null>(
    null
  );
  const [tagDraft, setTagDraft] = useState('');

  // Batch URL / list import modal
  const [showBatchModal, setShowBatchModal] = useState(false);
  const [batchRawText, setBatchRawText] = useState('');
  const [batchDefaultCategory, setBatchDefaultCategory] = useState('');
  const batchFileRef = useRef<HTMLInputElement>(null);
  const multiImageInputRef = useRef<HTMLInputElement>(null);
  const modalImageInputRef = useRef<HTMLInputElement>(null);

  const [checkingLinkIds, setCheckingLinkIds] = useState<Record<string, boolean>>({});
  const [checkingAllVisible, setCheckingAllVisible] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<SourceReferenceRecord | null>(
    null
  );
  const [notice, setNotice] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(null), 3400);
  };

  const allCategories = useMemo(() => {
    const set = new Set<string>();
    references.forEach((item) => {
      if (item.category.trim()) set.add(item.category.trim());
    });
    return Array.from(set).sort();
  }, [references]);

  const allTags = useMemo(() => {
    const set = new Set<string>();
    references.forEach((item) => {
      item.tags.forEach((tg) => {
        if (tg.trim()) set.add(tg.trim());
      });
    });
    return Array.from(set).sort();
  }, [references]);

  const filteredReferences = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = references.filter((item) => {
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (typeFilter !== 'all' && item.referenceType !== typeFilter) return false;
      if (
        copyrightFilter !== 'all' &&
        item.copyrightStatus !== copyrightFilter
      ) {
        return false;
      }
      if (
        permissionFilter !== 'all' &&
        item.usagePermission !== permissionFilter
      ) {
        return false;
      }
      if (tagFilter !== 'all' && !item.tags.includes(tagFilter)) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.creator.toLowerCase().includes(q) ||
        item.publisherOrPlatform.toLowerCase().includes(q) ||
        item.sourceUrl.toLowerCase().includes(q) ||
        item.notes.toLowerCase().includes(q) ||
        item.rightsNotes.toLowerCase().includes(q) ||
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
    references,
    searchQuery,
    categoryFilter,
    typeFilter,
    copyrightFilter,
    permissionFilter,
    tagFilter,
    sortBy,
  ]);

  const hasActiveFilters =
    Boolean(searchQuery.trim()) ||
    categoryFilter !== 'all' ||
    typeFilter !== 'all' ||
    copyrightFilter !== 'all' ||
    permissionFilter !== 'all' ||
    tagFilter !== 'all';

  const handleCheckSingleLink = async (item: SourceReferenceRecord) => {
    if (!item.sourceUrl.trim()) return;
    if (!isOnline) {
      showToast(r.linkCheckNoticeOffline);
      return;
    }
    setCheckingLinkIds((prev) => ({ ...prev, [item.id]: true }));
    try {
      const outcome = await checkSourceUrlAvailability(
        item.sourceUrl,
        item.linkStatus
      );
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
    const targets = filteredReferences.filter((item) => item.sourceUrl.trim());
    if (targets.length === 0) return;

    setCheckingAllVisible(true);
    let count = 0;
    try {
      for (const item of targets) {
        const outcome = await checkSourceUrlAvailability(
          item.sourceUrl,
          item.linkStatus
        );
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

  const handleBatchImageUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const now = Date.now();
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const rec = createBlankReferenceRecord({
        id: `ref_${now}_${i}_${Math.random().toString(36).slice(2, 6)}`,
        title: file.name.replace(/\.[^.]+$/, ''),
        referenceType: 'image',
        imageBlob: file,
        imageFileName: file.name,
        imageMimeType: file.type || 'image/png',
        dateAdded: now + i,
        updatedAt: now + i,
      });
      await onSaveReference(rec);
    }
    showToast(r.batchImportedNotice(files.length));
  };

  const handleRunBatchImport = async () => {
    const parsed = parseBatchReferenceInput(batchRawText, {
      defaultCategory: batchDefaultCategory,
    });
    if (parsed.length === 0) return;
    for (const rec of parsed) {
      await onSaveReference(rec);
    }
    setShowBatchModal(false);
    setBatchRawText('');
    setBatchDefaultCategory('');
    showToast(r.batchImportedNotice(parsed.length));
  };

  const handleExport = (fmt: 'json' | 'csv') => {
    const dateStamp = new Date().toISOString().slice(0, 10);
    const content =
      fmt === 'csv'
        ? exportReferencesToCsv(references)
        : exportReferencesToJson(references);
    const mime =
      fmt === 'csv'
        ? 'text/csv;charset=utf-8'
        : 'application/json;charset=utf-8';
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `source-references-${dateStamp}.${fmt}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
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
    const messyLinks = canvasItems.filter((c) =>
      item.linkedMessyItemIds.includes(c.id)
    );
    const canvasLinks = creativeCanvases.filter((cc) =>
      item.linkedCanvasIds.includes(cc.id)
    );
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

  return (
    <div className="h-full flex flex-col bg-[#F6F5F0] dark:bg-[#161715] overflow-hidden">
      <input
        ref={multiImageInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          void handleBatchImageUpload(e.target.files);
          e.target.value = '';
        }}
      />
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
              onClick={() => multiImageInputRef.current?.click()}
              className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-[#1E1F1C]/15 dark:border-white/15 bg-white dark:bg-[#232421] text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#EFECE5] dark:hover:bg-[#2A2C29] cursor-pointer"
            >
              <ImagePlus className="w-3.5 h-3.5" />
              <span>{r.uploadImagesBtn}</span>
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
              disabled={references.length === 0}
              onClick={() => handleExport('csv')}
              className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-[#1E1F1C]/15 dark:border-white/15 bg-white dark:bg-[#232421] text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#EFECE5] dark:hover:bg-[#2A2C29] disabled:opacity-40 cursor-pointer"
            >
              {r.exportCsvBtn}
            </button>
            <button
              type="button"
              disabled={references.length === 0}
              onClick={() => handleExport('json')}
              className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-[#1E1F1C]/15 dark:border-white/15 bg-white dark:bg-[#232421] text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#EFECE5] dark:hover:bg-[#2A2C29] disabled:opacity-40 cursor-pointer"
            >
              {r.exportJsonBtn}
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

        {/* User-Maintained Rights Disclaimer + Offline Banner */}
        <div className="flex flex-col sm:flex-row gap-2 text-[11.5px]">
          <div className="flex-1 flex items-start gap-2 rounded-lg bg-[#F4F1EA] dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 px-3 py-2 text-[#5D5B55] dark:text-[#A8A49B]">
            <ShieldAlert className="w-3.5 h-3.5 mt-0.5 shrink-0 text-[#8C6D3F] dark:text-[#D5B57B]" />
            <span>{r.rightsDisclaimer}</span>
          </div>
          {!isOnline && (
            <div className="flex items-start gap-2 rounded-lg bg-amber-50 dark:bg-amber-950/45 border border-amber-200 dark:border-amber-900 px-3 py-2 text-amber-900 dark:text-amber-200">
              <WifiOff className="w-3.5 h-3.5 mt-0.5 shrink-0" />
              <span>{r.offlineLinkBanner}</span>
            </div>
          )}
        </div>

        {notice && (
          <div className="rounded-lg bg-[#EBF2EF] dark:bg-[#22352E] border border-[#2F5E4E]/25 px-3 py-2 text-xs text-[#2F5E4E] dark:text-[#88C7B0] flex items-center gap-2">
            <Check className="w-3.5 h-3.5 shrink-0" />
            <span>{notice}</span>
          </div>
        )}
      </header>

      {/* Search, Filters & View Switcher */}
      <div className="px-4 sm:px-6 py-3 bg-[#FAF9F5] dark:bg-[#1C1D1B] border-b border-[#1E1F1C]/10 dark:border-white/10 space-y-2.5 shrink-0 text-xs">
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

          <button
            type="button"
            disabled={
              checkingAllVisible ||
              !isOnline ||
              filteredReferences.every((item) => !item.sourceUrl.trim())
            }
            onClick={() => void handleCheckVisibleLinks()}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#EFECE5] dark:bg-[#2A2C29] hover:bg-[#E5E0D5] dark:hover:bg-[#353733] text-[#1E1F1C] dark:text-[#ECEAE4] disabled:opacity-45 cursor-pointer"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${checkingAllVisible ? 'animate-spin' : ''}`}
            />
            <span>
              {checkingAllVisible ? r.checkingLinksBtn : r.checkVisibleLinksBtn}
            </span>
          </button>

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
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          <select
            value={typeFilter}
            onChange={(e) =>
              setTypeFilter(e.target.value as 'all' | ReferenceType)
            }
            className="px-2.5 py-1 rounded bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4]"
          >
            <option value="all">{r.filterTypeAll}</option>
            {(Object.keys(r.refTypes) as ReferenceType[]).map((key) => (
              <option key={key} value={key}>
                {r.refTypes[key]}
              </option>
            ))}
          </select>

          <select
            value={copyrightFilter}
            onChange={(e) =>
              setCopyrightFilter(
                e.target.value as 'all' | ReferenceCopyrightStatus
              )
            }
            className="px-2.5 py-1 rounded bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4]"
          >
            <option value="all">{r.filterCopyrightAll}</option>
            {(Object.keys(r.copyrightStatuses) as ReferenceCopyrightStatus[]).map(
              (key) => (
                <option key={key} value={key}>
                  {r.copyrightStatuses[key]}
                </option>
              )
            )}
          </select>

          <select
            value={permissionFilter}
            onChange={(e) =>
              setPermissionFilter(
                e.target.value as 'all' | ReferenceUsagePermission
              )
            }
            className="px-2.5 py-1 rounded bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4]"
          >
            <option value="all">{r.filterPermissionAll}</option>
            {(Object.keys(r.usagePermissions) as ReferenceUsagePermission[]).map(
              (key) => (
                <option key={key} value={key}>
                  {r.usagePermissions[key]}
                </option>
              )
            )}
          </select>

          {allTags.length > 0 && (
            <select
              value={tagFilter}
              onChange={(e) => setTagFilter(e.target.value)}
              className="px-2.5 py-1 rounded bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4]"
            >
              <option value="all">{r.filterTagAll}</option>
              {allTags.map((tg) => (
                <option key={tg} value={tg}>
                  #{tg}
                </option>
              ))}
            </select>
          )}

          <select
            value={sortBy}
            onChange={(e) =>
              setSortBy(
                e.target.value as
                  | 'dateDesc'
                  | 'dateAsc'
                  | 'titleAsc'
                  | 'pubDateDesc'
              )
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
            {r.countLabel(filteredReferences.length, references.length)}
          </span>
        </div>
      </div>

      {/* Main Content Area */}
      <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6">
        {references.length === 0 ? (
          <div className="max-w-lg mx-auto mt-10 rounded-xl border border-dashed border-[#1E1F1C]/15 dark:border-white/15 bg-white/60 dark:bg-[#232421]/60 p-8 text-center space-y-3">
            <Bookmark className="w-8 h-8 mx-auto text-[#7A7770]" />
            <h3 className="text-sm font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
              {r.emptyTitle}
            </h3>
            <p className="text-xs text-[#6E6C66] dark:text-[#9D9A93] leading-relaxed">
              {r.emptyDesc}
            </p>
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
                onClick={() => setShowBatchModal(true)}
                className="px-3.5 py-2 text-xs font-medium rounded-lg bg-[#EFECE5] dark:bg-[#2A2C29] text-[#1E1F1C] dark:text-[#ECEAE4] cursor-pointer"
              >
                {r.batchImportBtn}
              </button>
            </div>
          </div>
        ) : filteredReferences.length === 0 ? (
          <div className="text-center py-12 text-xs text-[#6E6C66] dark:text-[#9D9A93]">
            {r.noMatches}
          </div>
        ) : viewMode === 'gallery' ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 max-w-7xl mx-auto">
            {filteredReferences.map((item) => (
              <article
                key={item.id}
                className="rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 overflow-hidden flex flex-col"
              >
                {item.imageBlob ? (
                  <div className="h-44 bg-[#EFECE5] dark:bg-[#171816] border-b border-[#1E1F1C]/8 dark:border-white/8 overflow-hidden">
                    <RefImagePreview
                      blob={item.imageBlob}
                      alt={item.title || r.unnamedRef}
                      className="w-full h-full object-cover"
                    />
                  </div>
                ) : (
                  <div className="px-4 pt-3 pb-1 flex items-center justify-between text-[11px] text-[#6E6C66] dark:text-[#9D9A93]">
                    <span>{r.refTypes[item.referenceType]}</span>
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
                    {item.imageBlob && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#EFECE5] dark:bg-[#2A2C29] text-[#5D5B55] dark:text-[#A8A49B] shrink-0">
                        {r.refTypes[item.referenceType]}
                      </span>
                    )}
                  </div>

                  <div className="text-[11.5px] text-[#5D5B55] dark:text-[#A8A49B] space-y-0.5">
                    <div>
                      {item.creator || r.unknownCreator}
                      {item.publisherOrPlatform
                        ? ` · ${item.publisherOrPlatform}`
                        : ''}
                      {item.publicationDate ? ` · ${item.publicationDate}` : ''}
                    </div>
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

                  {/* Rights & Link Badges (always visible alongside image/source) */}
                  <div className="flex flex-wrap gap-1 pt-0.5">
                    <span className="px-2 py-0.5 rounded bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/10 dark:border-white/10 text-[10.5px] text-[#4F4D47] dark:text-[#C2BEB5]">
                      {r.copyrightStatuses[item.copyrightStatus]}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/10 dark:border-white/10 text-[10.5px] text-[#4F4D47] dark:text-[#C2BEB5]">
                      {r.usagePermissions[item.usagePermission]}
                    </span>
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
                        <span
                          key={tg}
                          className="text-[10.5px] text-[#6E6C66] dark:text-[#9D9A93]"
                        >
                          #{tg}
                        </span>
                      ))}
                    </div>
                  )}

                  {renderWorkspaceLinks(item)}

                  <div className="mt-auto pt-2 border-t border-[#1E1F1C]/8 dark:border-white/8 flex flex-wrap items-center gap-1.5">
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
                      onClick={() => setPendingDelete(item)}
                      className="p-1 text-[#7A7770] hover:text-red-700 dark:hover:text-red-400 cursor-pointer ml-auto"
                      aria-label={r.deleteBtn}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="max-w-6xl mx-auto space-y-2.5">
            {filteredReferences.map((item) => (
              <article
                key={item.id}
                className="rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-4 flex flex-col sm:flex-row gap-4 text-xs"
              >
                {item.imageBlob && (
                  <div className="w-full sm:w-32 h-28 rounded-lg overflow-hidden bg-[#EFECE5] dark:bg-[#171816] shrink-0">
                    <RefImagePreview
                      blob={item.imageBlob}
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
                    </div>

                    <div className="flex items-center gap-1.5">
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
                        onClick={() => setPendingDelete(item)}
                        className="p-1 text-[#7A7770] hover:text-red-700 dark:hover:text-red-400 cursor-pointer"
                        aria-label={r.deleteBtn}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="text-[11.5px] text-[#5D5B55] dark:text-[#A8A49B] font-tabular">
                    {item.creator || r.unknownCreator}
                    {item.publisherOrPlatform
                      ? ` · ${item.publisherOrPlatform}`
                      : ''}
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
                      {item.linkStatusDetail && (
                        <span className="text-[10.5px] text-[#6E6C66] dark:text-[#9D9A93] truncate">
                          ({item.linkStatusDetail})
                        </span>
                      )}
                    </div>
                  )}

                  <div className="flex flex-wrap gap-1.5 pt-0.5 text-[10.5px]">
                    <span className="px-2 py-0.5 rounded bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/10 dark:border-white/10">
                      {r.fieldCopyright}: {r.copyrightStatuses[item.copyrightStatus]}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/10 dark:border-white/10">
                      {r.fieldUsagePermission}: {r.usagePermissions[item.usagePermission]}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/10 dark:border-white/10">
                      {r.fieldCommercialUse}: {r.commercialUses[item.commercialUse]}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/10 dark:border-white/10">
                      {r.fieldAttribution}: {r.attributions[item.attribution]}
                    </span>
                  </div>

                  {(item.notes || item.rightsNotes) && (
                    <p className="text-[#4F4D47] dark:text-[#C2BEB5] break-words">
                      {[item.notes, item.rightsNotes].filter(Boolean).join(' — ')}
                    </p>
                  )}

                  {renderWorkspaceLinks(item)}
                </div>
              </article>
            ))}
          </div>
        )}
      </div>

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
                  onChange={(e) =>
                    setEditingRecord({ ...editingRecord, title: e.target.value })
                  }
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
                  onChange={(e) =>
                    setEditingRecord({
                      ...editingRecord,
                      sourceUrl: e.target.value,
                    })
                  }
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
                  onChange={(e) =>
                    setEditingRecord({ ...editingRecord, creator: e.target.value })
                  }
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
                  onChange={(e) =>
                    setEditingRecord({
                      ...editingRecord,
                      publisherOrPlatform: e.target.value,
                    })
                  }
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
                  onChange={(e) =>
                    setEditingRecord({
                      ...editingRecord,
                      publicationDate: e.target.value,
                    })
                  }
                  placeholder={r.fieldPubDatePlaceholder}
                  className="w-full px-2.5 py-1.5 rounded bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4]"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] text-[#6E6C66] dark:text-[#9D9A93] mb-1">
                    {r.fieldCategory}
                  </label>
                  <input
                    type="text"
                    value={editingRecord.category}
                    onChange={(e) =>
                      setEditingRecord({
                        ...editingRecord,
                        category: e.target.value,
                      })
                    }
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
                      <option key={key} value={key}>
                        {r.refTypes[key]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {/* Preview Image Upload */}
            <div className="rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/8 dark:border-white/10 p-3 flex flex-wrap items-center gap-3">
              {editingRecord.imageBlob && (
                <RefImagePreview
                  blob={editingRecord.imageBlob}
                  alt={editingRecord.title || r.unnamedRef}
                  className="w-20 h-16 object-cover rounded border border-[#1E1F1C]/10"
                />
              )}
              <div className="flex-1 min-w-[160px]">
                <div className="text-[11px] font-medium text-[#1E1F1C] dark:text-[#ECEAE4] mb-1">
                  {r.fieldImage}
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => modalImageInputRef.current?.click()}
                    className="px-2.5 py-1 rounded bg-white dark:bg-[#232421] border border-[#1E1F1C]/15 dark:border-white/15 cursor-pointer"
                  >
                    {r.uploadImageBtn}
                  </button>
                  {editingRecord.imageBlob && (
                    <button
                      type="button"
                      onClick={() =>
                        setEditingRecord({
                          ...editingRecord,
                          imageBlob: undefined,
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
                onChange={(e) =>
                  setEditingRecord({ ...editingRecord, notes: e.target.value })
                }
                placeholder={r.fieldNotesPlaceholder}
                className="w-full px-2.5 py-2 rounded bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4]"
              />
            </div>

            {/* User-Maintained Usage & Copyright Tracking */}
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
                    {(
                      Object.keys(r.copyrightStatuses) as ReferenceCopyrightStatus[]
                    ).map((key) => (
                      <option key={key} value={key}>
                        {r.copyrightStatuses[key]}
                      </option>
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
                    {(
                      Object.keys(r.usagePermissions) as ReferenceUsagePermission[]
                    ).map((key) => (
                      <option key={key} value={key}>
                        {r.usagePermissions[key]}
                      </option>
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
                    {(
                      Object.keys(r.commercialUses) as ReferenceCommercialUse[]
                    ).map((key) => (
                      <option key={key} value={key}>
                        {r.commercialUses[key]}
                      </option>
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
                        attribution:
                          e.target.value as ReferenceAttributionRequirement,
                      })
                    }
                    className="w-full px-2 py-1.5 rounded bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4]"
                  >
                    {(
                      Object.keys(r.attributions) as ReferenceAttributionRequirement[]
                    ).map((key) => (
                      <option key={key} value={key}>
                        {r.attributions[key]}
                      </option>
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
                  onChange={(e) =>
                    setEditingRecord({
                      ...editingRecord,
                      rightsNotes: e.target.value,
                    })
                  }
                  placeholder={r.fieldRightsNotesPlaceholder}
                  className="w-full px-2.5 py-1.5 rounded bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4]"
                />
              </div>
            </div>

            {/* Workspace Links */}
            {(canvasItems.length > 0 || creativeCanvases.length > 0) && (
              <div className="rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/8 dark:border-white/10 p-3.5 space-y-2">
                <div className="font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                  {r.linksSectionTitle}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="max-h-28 overflow-y-auto space-y-1">
                    <div className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93]">
                      {r.linkMessyLabel}
                    </div>
                    {canvasItems.map((it) => (
                      <label key={it.id} className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={editingRecord.linkedMessyItemIds.includes(it.id)}
                          onChange={(e) =>
                            setEditingRecord({
                              ...editingRecord,
                              linkedMessyItemIds: e.target.checked
                                ? [...editingRecord.linkedMessyItemIds, it.id]
                                : editingRecord.linkedMessyItemIds.filter(
                                    (x) => x !== it.id
                                  ),
                            })
                          }
                          className="accent-[#2F5E4E]"
                        />
                        <span className="truncate">
                          {it.title || it.fileName || it.id}
                        </span>
                      </label>
                    ))}
                  </div>
                  <div className="max-h-28 overflow-y-auto space-y-1">
                    <div className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93]">
                      {r.linkCanvasLabel}
                    </div>
                    {creativeCanvases.map((cc) => (
                      <label key={cc.id} className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={editingRecord.linkedCanvasIds.includes(cc.id)}
                          onChange={(e) =>
                            setEditingRecord({
                              ...editingRecord,
                              linkedCanvasIds: e.target.checked
                                ? [...editingRecord.linkedCanvasIds, cc.id]
                                : editingRecord.linkedCanvasIds.filter(
                                    (x) => x !== cc.id
                                  ),
                            })
                          }
                          className="accent-[#2F5E4E]"
                        />
                        <span className="truncate">{cc.title}</span>
                      </label>
                    ))}
                  </div>
                </div>
              </div>
            )}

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

      {/* Batch Import Modal */}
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

      {/* Delete Confirmation Modal */}
      {pendingDelete && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 p-5 space-y-4 shadow-xl text-xs">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-5 h-5 text-red-700 dark:text-red-400 shrink-0 mt-0.5" />
              <div className="text-sm font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                {r.confirmDeletePrompt(
                  pendingDelete.title || pendingDelete.sourceUrl || r.unnamedRef
                )}
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingDelete(null)}
                className="px-3 py-1.5 rounded-md bg-[#EFECE5] dark:bg-[#2A2C29] cursor-pointer"
              >
                {r.cancelBtn}
              </button>
              <button
                type="button"
                onClick={() => {
                  const delId = pendingDelete.id;
                  setPendingDelete(null);
                  void onDeleteReference(delId);
                }}
                className="px-3.5 py-1.5 rounded-md bg-red-700 hover:bg-red-800 text-white font-medium cursor-pointer"
              >
                {r.confirmDeleteBtn}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
