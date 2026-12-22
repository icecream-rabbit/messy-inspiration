import { AppLanguage } from '../types/models';

export interface BulkReferencesCopy {
  bulkUploadBtn: string;
  bulkUploadTitle: string;
  bulkUploadHint: string;
  dropZoneTitle: string;
  dropZoneSubtitle: string;
  addMoreFiles: string;
  pendingCount: (n: number) => string;
  removeFile: string;
  scanningDuplicates: string;
  duplicateBadge: string;
  duplicateSummary: (dups: number, unique: number) => string;
  skipDuplicatesLabel: string;
  defaultCategoryLabel: string;
  defaultFolderLabel: string;
  defaultTagsLabel: string;
  startImport: (n: number) => string;
  cancelImport: string;
  importingProgress: (done: number, total: number) => string;
  importSummaryTitle: string;
  importSummaryBody: (added: number, skipped: number, failed: number) => string;
  failedFilesHeading: string;
  quotaWarningTitle: string;
  quotaWarningBody: (pct: string) => string;
  quotaEstimateNote: (mb: string) => string;
  tabActive: (n: number) => string;
  tabTrash: (n: number) => string;
  selectPage: string;
  selectAllMatching: (n: number) => string;
  deselectAll: string;
  selectedCount: (n: number) => string;
  scopePage: string;
  scopeAllMatching: string;
  bulkActionsLabel: string;
  bulkAddTags: string;
  bulkRemoveTags: string;
  bulkChangeCategory: string;
  bulkMoveFolder: string;
  bulkClearMetadata: string;
  bulkDelete: string;
  bulkApply: string;
  bulkTagsPlaceholder: string;
  bulkCategoryPlaceholder: string;
  bulkFolderPlaceholder: string;
  bulkClearConfirmTitle: string;
  bulkClearConfirmBody: (n: number) => string;
  bulkClearFieldTags: string;
  bulkClearFieldCategory: string;
  bulkClearFieldFolder: string;
  bulkClearFieldNotes: string;
  bulkUpdatedToast: (n: number) => string;
  undoToast: (n: number) => string;
  undoBtn: string;
  deleteModalTitle: (n: number) => string;
  deleteMoveToTrash: string;
  deleteMoveToTrashHint: string;
  deleteKeepFile: string;
  deleteKeepFileHint: string;
  deletePermanent: string;
  deletePermanentHint: string;
  sharedAssetWarning: (sharedCount: number) => string;
  confirmDeleteBtn: string;
  trashBanner: string;
  restoreSelected: string;
  permanentDeleteSelected: string;
  emptyTrashBtn: string;
  emptyTrashConfirm: (n: number) => string;
  trashedOn: string;
  detachedBadge: string;
  folderFilterAll: string;
  fieldFolder: string;
  fieldFolderPlaceholder: string;
  pagePrev: string;
  pageNext: string;
  pageInfo: (page: number, totalPages: number, totalItems: number) => string;
  exportModalTitle: string;
  exportScopeLabel: string;
  exportScopeAll: (n: number) => string;
  exportScopeFiltered: (n: number) => string;
  exportScopeSelected: (n: number) => string;
  exportFormatLabel: string;
  exportFormatZip: string;
  exportFormatZipHint: string;
  exportFormatJson: string;
  exportFormatJsonHint: string;
  exportFormatCsv: string;
  exportFormatCsvHint: string;
  exportFormatMd: string;
  exportFormatMdHint: string;
  exportStartBtn: string;
  exportDoneToast: (filename: string) => string;
  originalPreservedNote: string;
  noImageMatches: string;
}

export interface ResearchLibraryCopy {
  title: string;
  subtitle: string;
  aiBadge: string;
  webSearchBannerTitle: string;
  webSearchBannerBody: string;
  newRecordBtn: string;
  importBtn: string;
  exportBtn: string;
  tabActive: (n: number) => string;
  tabTrash: (n: number) => string;
  searchPlaceholder: string;
  filterAllVerification: string;
  filterAllEvidence: string;
  filterAllOrigin: string;
  emptyTitle: string;
  emptyBody: string;
  emptyTrashBody: string;
  importModalTitle: string;
  importFilesLabel: string;
  importFilesHint: string;
  importPasteLabel: string;
  importPastePlaceholder: string;
  importActionBtn: string;
  importDoneToast: (n: number) => string;
  saveBtn: string;
  cancelBtn: string;
  closeBtn: string;
  deleteToTrashBtn: string;
  restoreBtn: string;
  deletePermanentBtn: string;
  editorNewTitle: string;
  editorEditTitle: string;
  sectionIdentity: string;
  sectionContent: string;
  sectionRights: string;
  sectionAiReview: string;
  sectionBuddyAccess: string;
  fieldTitle: string;
  fieldSourceUrl: string;
  fieldSourceName: string;
  fieldSourceType: string;
  fieldAuthor: string;
  fieldPublicationDate: string;
  fieldPeriodDescribed: string;
  fieldRegionContext: string;
  fieldSubject: string;
  fieldCategory: string;
  fieldFolder: string;
  fieldTags: string;
  fieldOrigin: string;
  fieldVerification: string;
  fieldEvidence: string;
  fieldUserNotes: string;
  fieldOriginalContent: string;
  fieldOriginalContentHint: string;
  fieldCopyrightStatus: string;
  fieldUsagePermission: string;
  fieldLicenseDetails: string;
  fieldAttribution: string;
  evaluateReliabilityBtn: string;
  assessCopyrightBtn: string;
  evaluatingLabel: string;
  aiEvaluationHeading: string;
  aiCopyrightHeading: string;
  aiNotVerifiedNotice: string;
  aiNotLegalAdviceNotice: string;
  aiFactsLabel: string;
  aiInterpretationsLabel: string;
  aiUnknownsLabel: string;
  aiCaveatsLabel: string;
  aiModelMeta: (model: string, date: string) => string;
  aiErrorPrefix: string;
  buddyAccessHint: string;
  buddyAllowRecord: string;
  buddyAllowDocuments: string;
  buddyAllowImages: string;
  buddyAllowNotes: string;
  buddyAllowAiEvaluations: string;
  buddySharedBadge: string;
  buddyPrivateBadge: string;
  verificationLabels: Record<
    'unverified' | 'needs_review' | 'verified_by_user' | 'disputed',
    string
  >;
  evidenceLabels: Record<
    | 'strong_supporting'
    | 'well_supported'
    | 'tentative'
    | 'unverified'
    | 'conflicting'
    | 'insufficient_information',
    string
  >;
  copyrightEvalLabels: Record<
    | 'license_identified'
    | 'public_domain_needs_verification'
    | 'permission_or_attribution_required'
    | 'potential_restrictions'
    | 'license_unknown',
    string
  >;
  originLabels: Record<
    'user_import' | 'manual_url' | 'manual_entry' | 'ai_assisted_note',
    string
  >;
  bulkSelected: (n: number) => string;
  bulkAddTags: string;
  bulkChangeCategory: string;
  bulkDeleteTrash: string;
  bulkRestore: string;
  bulkDeletePerm: string;
  selectAllPage: string;
  deselectAll: string;
  pagePrev: string;
  pageNext: string;
  pageInfo: (page: number, totalPages: number, totalItems: number) => string;
  exportModalTitle: string;
  exportFormatZip: string;
  exportFormatJson: string;
  exportFormatCsv: string;
  exportFormatMd: string;
  exportScopeAll: (n: number) => string;
  exportScopeFiltered: (n: number) => string;
  exportScopeSelected: (n: number) => string;
  exportNote: string;
  exportStartBtn: string;
}

export interface ResearchAndBulkCopy {
  bulk: BulkReferencesCopy;
  research: ResearchLibraryCopy;
}

const EN: ResearchAndBulkCopy = {
  bulk: {
    bulkUploadBtn: 'Bulk Image Upload',
    bulkUploadTitle: 'Bulk Image Upload',
    bulkUploadHint:
      'Original images are stored untouched in IndexedDB (never compressed or resized). Lightweight thumbnails are stored separately for fast browsing.',
    dropZoneTitle: 'Drop images here or click to select',
    dropZoneSubtitle: 'Supports JPG, PNG, WebP, GIF, AVIF, SVG, BMP (bounded concurrency for 1,000+ files)',
    addMoreFiles: 'Add More Files',
    pendingCount: (n) => `${n} queued`,
    removeFile: 'Remove',
    scanningDuplicates: 'Checking SHA-256 hashes for duplicates...',
    duplicateBadge: 'Duplicate',
    duplicateSummary: (dups, unique) => `${unique} new · ${dups} duplicate(s) detected`,
    skipDuplicatesLabel: 'Skip duplicate files already in library or batch',
    defaultCategoryLabel: 'Default category (optional)',
    defaultFolderLabel: 'Folder / collection (optional)',
    defaultTagsLabel: 'Default tags (comma-separated)',
    startImport: (n) => `Import ${n} file(s)`,
    cancelImport: 'Cancel Import',
    importingProgress: (done, total) => `Importing ${done} / ${total}`,
    importSummaryTitle: 'Import finished',
    importSummaryBody: (added, skipped, failed) =>
      `Added ${added}, skipped ${skipped} duplicate(s), failed ${failed}.`,
    failedFilesHeading: 'Failed files',
    quotaWarningTitle: 'Storage quota is running low',
    quotaWarningBody: (pct) =>
      `Browser storage is currently ${pct}% full. Large batches may fail — consider exporting a ZIP backup first.`,
    quotaEstimateNote: (mb) => `Selected batch size: ~${mb} MB`,
    tabActive: (n) => `Active (${n})`,
    tabTrash: (n) => `Trash (${n})`,
    selectPage: 'Select page',
    selectAllMatching: (n) => `Select all matching (${n})`,
    deselectAll: 'Deselect all',
    selectedCount: (n) => `${n} selected`,
    scopePage: 'visible page',
    scopeAllMatching: 'all matching filter',
    bulkActionsLabel: 'Bulk actions',
    bulkAddTags: 'Add tags',
    bulkRemoveTags: 'Remove tags',
    bulkChangeCategory: 'Set category',
    bulkMoveFolder: 'Move to folder',
    bulkClearMetadata: 'Clear metadata',
    bulkDelete: 'Delete',
    bulkApply: 'Apply',
    bulkTagsPlaceholder: 'tag1, tag2',
    bulkCategoryPlaceholder: 'Category name',
    bulkFolderPlaceholder: 'Folder / collection',
    bulkClearConfirmTitle: 'Clear selected metadata?',
    bulkClearConfirmBody: (n) =>
      `Choose which metadata fields to clear across ${n} selected record(s). Local files will remain intact.`,
    bulkClearFieldTags: 'Tags',
    bulkClearFieldCategory: 'Category',
    bulkClearFieldFolder: 'Folder / collection',
    bulkClearFieldNotes: 'Notes',
    bulkUpdatedToast: (n) => `Updated ${n} record(s).`,
    undoToast: (n) => `Moved ${n} record(s) to Trash.`,
    undoBtn: 'Undo',
    deleteModalTitle: (n) => `Delete ${n} selected record(s)`,
    deleteMoveToTrash: 'Move to Trash (recommended)',
    deleteMoveToTrashHint: 'Recoverable from the Trash tab. Local files stay preserved.',
    deleteKeepFile: 'Remove record, keep local file',
    deleteKeepFileHint: 'Removes metadata record to Trash while keeping the stored asset intact.',
    deletePermanent: 'Permanently delete record & unshared local files',
    deletePermanentHint: 'Cannot be undone. Shared assets referenced by other records or Research Library are kept safely.',
    sharedAssetWarning: (n) =>
      `${n} attached file(s) are shared with other records or the Research Library and will NOT be deleted.`,
    confirmDeleteBtn: 'Confirm',
    trashBanner: 'Items in Trash stay saved locally until you restore or permanently delete them.',
    restoreSelected: 'Restore selected',
    permanentDeleteSelected: 'Delete permanently',
    emptyTrashBtn: 'Empty Trash',
    emptyTrashConfirm: (n) =>
      `Permanently delete all ${n} item(s) in Trash? Shared files used elsewhere will still be preserved. This cannot be undone.`,
    trashedOn: 'Deleted',
    detachedBadge: 'File kept locally',
    folderFilterAll: 'All folders',
    fieldFolder: 'Folder / Collection',
    fieldFolderPlaceholder: 'e.g. Renaissance Architecture',
    pagePrev: 'Previous',
    pageNext: 'Next',
    pageInfo: (page, totalPages, totalItems) => `Page ${page} / ${totalPages} (${totalItems} items)`,
    exportModalTitle: 'Export & Backup References',
    exportScopeLabel: 'Export scope',
    exportScopeAll: (n) => `Entire collection (${n})`,
    exportScopeFiltered: (n) => `Current filter (${n})`,
    exportScopeSelected: (n) => `Selected items (${n})`,
    exportFormatLabel: 'Format',
    exportFormatZip: 'ZIP Backup (Full)',
    exportFormatZipHint: 'Includes metadata, tags, relationships, and untouched original image/file assets.',
    exportFormatJson: 'JSON Backup',
    exportFormatJsonHint: 'Single-file portable JSON with embedded blobs for round-trip restore.',
    exportFormatCsv: 'CSV Spreadsheet',
    exportFormatCsvHint: 'Metadata & notes only (not a full binary backup).',
    exportFormatMd: 'Markdown Document',
    exportFormatMdHint: 'Human-readable notes & source log (not a full binary backup).',
    exportStartBtn: 'Download Export',
    exportDoneToast: (name) => `Exported ${name}`,
    originalPreservedNote: 'Original file preserved untouched',
    noImageMatches: 'Unsupported file skipped',
  },
  research: {
    title: 'AI Research Library',
    subtitle: 'AI Mode workspace for imported sources, verification notes, and cautious AI-assisted evaluations.',
    aiBadge: 'AI Mode',
    webSearchBannerTitle: 'No external web search provider configured',
    webSearchBannerBody:
      'Local models (Ollama / LM Studio) cannot browse the live web. Import your own articles, PDFs, TXT, JSON, CSV, URLs, or images here for AI-assisted review.',
    newRecordBtn: 'New Source',
    importBtn: 'Import Sources',
    exportBtn: 'Export',
    tabActive: (n) => `Library (${n})`,
    tabTrash: (n) => `Trash (${n})`,
    searchPlaceholder: 'Search title, author, subject, notes, tags, or URL...',
    filterAllVerification: 'All verification',
    filterAllEvidence: 'All evidence levels',
    filterAllOrigin: 'All origins',
    emptyTitle: 'Your Research Library is empty',
    emptyBody: 'Save first, organize later — every field is optional. Import files, paste URLs, or add a source manually.',
    emptyTrashBody: 'Trash is empty.',
    importModalTitle: 'Import Research Sources',
    importFilesLabel: 'Upload files (images, PDF, TXT, MD, JSON, CSV)',
    importFilesHint: 'Files are stored locally in the shared asset store without altering originals. Text files have their excerpt saved in Original Content.',
    importPasteLabel: 'Paste URLs, Markdown links, CSV, or JSON',
    importPastePlaceholder: 'https://example.org/article\n[Museum Entry](https://example.org/entry)',
    importActionBtn: 'Import into Library',
    importDoneToast: (n) => `Imported ${n} research record(s).`,
    saveBtn: 'Save Record',
    cancelBtn: 'Cancel',
    closeBtn: 'Close',
    deleteToTrashBtn: 'Move to Trash',
    restoreBtn: 'Restore',
    deletePermanentBtn: 'Delete Permanently',
    editorNewTitle: 'New Research Source',
    editorEditTitle: 'Research Source Details',
    sectionIdentity: 'Source Identity & Metadata (all optional)',
    sectionContent: 'Original Content & Your Notes',
    sectionRights: 'Copyright & Licensing',
    sectionAiReview: 'AI-Assisted Evaluations (stored separately)',
    sectionBuddyAccess: 'Chat with Buddies Access (strict opt-in)',
    fieldTitle: 'Title',
    fieldSourceUrl: 'Source URL',
    fieldSourceName: 'Source Name / Archive',
    fieldSourceType: 'Type',
    fieldAuthor: 'Author / Creator',
    fieldPublicationDate: 'Publication Date',
    fieldPeriodDescribed: 'Period Described',
    fieldRegionContext: 'Region / Context',
    fieldSubject: 'Subject / Topic',
    fieldCategory: 'Category',
    fieldFolder: 'Folder / Collection',
    fieldTags: 'Tags (comma-separated)',
    fieldOrigin: 'Origin',
    fieldVerification: 'Verification Status (User-controlled)',
    fieldEvidence: 'Evidence Strength',
    fieldUserNotes: 'Your Notes',
    fieldOriginalContent: 'Original User-Imported Content',
    fieldOriginalContentHint: 'Preserved untouched by AI evaluations.',
    fieldCopyrightStatus: 'Copyright Status',
    fieldUsagePermission: 'Usage Permission',
    fieldLicenseDetails: 'License Details / Statement',
    fieldAttribution: 'Attribution Text',
    evaluateReliabilityBtn: 'Evaluate Reliability with AI',
    assessCopyrightBtn: 'Assess Copyright with AI',
    evaluatingLabel: 'Running evaluation...',
    aiEvaluationHeading: 'AI Source Reliability Evaluation',
    aiCopyrightHeading: 'AI Copyright / Licensing Assessment',
    aiNotVerifiedNotice:
      'AI evaluations never overwrite your original fields and never auto-promote an unverified source to verified.',
    aiNotLegalAdviceNotice: 'Not legal advice — verify license terms directly with the source publisher.',
    aiFactsLabel: 'Facts stated in provided material',
    aiInterpretationsLabel: 'AI interpretation',
    aiUnknownsLabel: 'Unknowns / needs verification',
    aiCaveatsLabel: 'Caveats & conflicts',
    aiModelMeta: (model, date) => `Model: ${model} · ${date}`,
    aiErrorPrefix: 'AI evaluation failed:',
    buddyAccessHint:
      'Buddies can ONLY read categories you explicitly enable below. Every flag defaults to OFF.',
    buddyAllowRecord: 'Allow Buddy to see this record metadata',
    buddyAllowDocuments: 'Allow Buddy to read imported document text',
    buddyAllowImages: 'Allow Buddy to reference image metadata',
    buddyAllowNotes: 'Allow Buddy to read your research notes',
    buddyAllowAiEvaluations: 'Allow Buddy to read AI evaluations',
    buddySharedBadge: 'Buddy-readable',
    buddyPrivateBadge: 'Private',
    verificationLabels: {
      unverified: 'Unverified',
      needs_review: 'Needs review',
      verified_by_user: 'Verified by user',
      disputed: 'Disputed',
    },
    evidenceLabels: {
      strong_supporting: 'Strong supporting',
      well_supported: 'Well-supported',
      tentative: 'Tentative',
      unverified: 'Unverified',
      conflicting: 'Conflicting',
      insufficient_information: 'Insufficient info',
    },
    copyrightEvalLabels: {
      license_identified: 'License identified',
      public_domain_needs_verification: 'Public domain (needs verification)',
      permission_or_attribution_required: 'Permission / attribution required',
      potential_restrictions: 'Potential restrictions',
      license_unknown: 'License unknown',
    },
    originLabels: {
      user_import: 'User import',
      manual_url: 'Manual URL',
      manual_entry: 'Manual entry',
      ai_assisted_note: 'AI-assisted note',
    },
    bulkSelected: (n) => `${n} selected`,
    bulkAddTags: 'Add tags',
    bulkChangeCategory: 'Set category',
    bulkDeleteTrash: 'Move to Trash',
    bulkRestore: 'Restore',
    bulkDeletePerm: 'Delete permanently',
    selectAllPage: 'Select page',
    deselectAll: 'Deselect',
    pagePrev: 'Prev',
    pageNext: 'Next',
    pageInfo: (page, totalPages, totalItems) => `Page ${page} / ${totalPages} (${totalItems})`,
    exportModalTitle: 'Export Research Library',
    exportFormatZip: 'ZIP Backup (with originals)',
    exportFormatJson: 'JSON Backup',
    exportFormatCsv: 'CSV Spreadsheet',
    exportFormatMd: 'Markdown Report',
    exportScopeAll: (n) => `All records (${n})`,
    exportScopeFiltered: (n) => `Filtered (${n})`,
    exportScopeSelected: (n) => `Selected (${n})`,
    exportNote: 'Original user data and AI assessments are kept clearly separated in every export format.',
    exportStartBtn: 'Download Export',
  },
};

const ZH_TW: ResearchAndBulkCopy = {
  bulk: {
    bulkUploadBtn: '批次上傳圖片',
    bulkUploadTitle: '批次上傳圖片',
    bulkUploadHint:
      '原始圖片將完整無損地保存於本機 IndexedDB（不會壓縮、縮放或修改原檔）。縮圖會另外獨立儲存以加速瀏覽。',
    dropZoneTitle: '拖曳圖片到此處，或點擊選取多個檔案',
    dropZoneSubtitle: '支援 JPG、PNG、WebP、GIF、AVIF、SVG、BMP（限量並行佇列，可穩定處理 1,000+ 張）',
    addMoreFiles: '繼續加入檔案',
    pendingCount: (n) => `待匯入 ${n} 張`,
    removeFile: '移除',
    scanningDuplicates: '正在計算 SHA-256 雜湊值檢查重複檔案…',
    duplicateBadge: '重複',
    duplicateSummary: (dups, unique) => `${unique} 個新檔案 · 偵測到 ${dups} 個重複`,
    skipDuplicatesLabel: '略過與圖庫或本批次相同的重複檔案',
    defaultCategoryLabel: '預設分類（選填）',
    defaultFolderLabel: '資料夾／合集（選填）',
    defaultTagsLabel: '預設標籤（以逗號分隔）',
    startImport: (n) => `開始匯入 ${n} 個檔案`,
    cancelImport: '取消匯入',
    importingProgress: (done, total) => `正在匯入 ${done} / ${total}`,
    importSummaryTitle: '批次匯入完成',
    importSummaryBody: (added, skipped, failed) =>
      `已新增 ${added} 筆、略過重複 ${skipped} 筆、失敗 ${failed} 筆。`,
    failedFilesHeading: '失敗檔案清單',
    quotaWarningTitle: '瀏覽器本機儲存空間偏低',
    quotaWarningBody: (pct) =>
      `目前本機儲存空間已使用 ${pct}%。大量匯入前建議先匯出 ZIP 完整備份以免寫入失敗。`,
    quotaEstimateNote: (mb) => `本次選取總容量：約 ${mb} MB`,
    tabActive: (n) => `使用中 (${n})`,
    tabTrash: (n) => `垃圾桶 (${n})`,
    selectPage: '全選本頁',
    selectAllMatching: (n) => `全選符合篩選 (${n})`,
    deselectAll: '取消選取',
    selectedCount: (n) => `已選取 ${n} 筆`,
    scopePage: '目前頁面',
    scopeAllMatching: '所有符合篩選項目',
    bulkActionsLabel: '批次操作',
    bulkAddTags: '新增標籤',
    bulkRemoveTags: '移除標籤',
    bulkChangeCategory: '變更分類',
    bulkMoveFolder: '移至資料夾',
    bulkClearMetadata: '清除中繼資料',
    bulkDelete: '刪除',
    bulkApply: '套用',
    bulkTagsPlaceholder: '標籤1, 標籤2',
    bulkCategoryPlaceholder: '輸入分類名稱',
    bulkFolderPlaceholder: '資料夾／合集名稱',
    bulkClearConfirmTitle: '確認清除所選中繼資料？',
    bulkClearConfirmBody: (n) =>
      `請勾選要從 ${n} 筆選取紀錄中清除的欄位，本機檔案不會被刪除。`,
    bulkClearFieldTags: '標籤',
    bulkClearFieldCategory: '分類',
    bulkClearFieldFolder: '資料夾／合集',
    bulkClearFieldNotes: '備註',
    bulkUpdatedToast: (n) => `已更新 ${n} 筆紀錄。`,
    undoToast: (n) => `已將 ${n} 筆紀錄移至垃圾桶。`,
    undoBtn: '復原',
    deleteModalTitle: (n) => `刪除所選的 ${n} 筆紀錄`,
    deleteMoveToTrash: '移至垃圾桶（建議）',
    deleteMoveToTrashHint: '可隨時從「垃圾桶」分頁復原，本機原始檔會安全保留。',
    deleteKeepFile: '移除紀錄並保留本機檔案',
    deleteKeepFileHint: '紀錄移至垃圾桶，但原始圖片／檔案資產仍保留於本機資產庫中。',
    deletePermanent: '永久刪除紀錄與未共用的本機檔案',
    deletePermanentHint: '此操作無法復原。若檔案仍被其他紀錄或 AI 研究資料庫引用，將自動保留不被刪除。',
    sharedAssetWarning: (n) =>
      `偵測到 ${n} 個檔案正被其他紀錄或 AI 研究資料庫共用，這些檔案將安全保留、不會被刪除。`,
    confirmDeleteBtn: '確認執行',
    trashBanner: '垃圾桶中的紀錄會持續保存於本機 IndexedDB，直到你復原或永久刪除。',
    restoreSelected: '復原所選',
    permanentDeleteSelected: '永久刪除',
    emptyTrashBtn: '清空垃圾桶',
    emptyTrashConfirm: (n) =>
      `確定永久刪除垃圾桶中的 ${n} 筆紀錄？仍被其他資料共用的本機檔案會保留。此操作無法復原。`,
    trashedOn: '刪除時間',
    detachedBadge: '已保留原檔',
    folderFilterAll: '所有資料夾',
    fieldFolder: '資料夾／合集',
    fieldFolderPlaceholder: '例：文藝復興建築參考',
    pagePrev: '上一頁',
    pageNext: '下一頁',
    pageInfo: (page, totalPages, totalItems) => `第 ${page} / ${totalPages} 頁（共 ${totalItems} 筆）`,
    exportModalTitle: '匯出與備份參考資料',
    exportScopeLabel: '匯出範圍',
    exportScopeAll: (n) => `全部收藏 (${n})`,
    exportScopeFiltered: (n) => `目前篩選結果 (${n})`,
    exportScopeSelected: (n) => `目前勾選項目 (${n})`,
    exportFormatLabel: '格式',
    exportFormatZip: 'ZIP 完整備份',
    exportFormatZipHint: '包含所有欄位、標籤、關聯與完整無損的原始圖片／檔案。',
    exportFormatJson: 'JSON 備份',
    exportFormatJsonHint: '單一可攜式 JSON（含內嵌檔案），可完整還原。',
    exportFormatCsv: 'CSV 試算表',
    exportFormatCsvHint: '僅匯出中繼資料與筆記（不含二進位圖片原檔）。',
    exportFormatMd: 'Markdown 文件',
    exportFormatMdHint: '適合閱讀的來源清單與筆記（不含二進位圖片原檔）。',
    exportStartBtn: '下載匯出檔',
    exportDoneToast: (name) => `已匯出 ${name}`,
    originalPreservedNote: '原始檔案未經修改',
    noImageMatches: '已略過不支援的檔案',
  },
  research: {
    title: 'AI 研究資料庫',
    subtitle: 'AI 模式專用：管理使用者匯入的來源資料、驗證筆記與謹慎的 AI 輔助評估。',
    aiBadge: 'AI 模式',
    webSearchBannerTitle: '尚未設定外部網路搜尋服務',
    webSearchBannerBody:
      '本機模型（Ollama / LM Studio）無法直接上網搜尋。請匯入你的文章、PDF、TXT、JSON、CSV、網址或圖片，由 AI 協助審閱與比較。',
    newRecordBtn: '新增來源',
    importBtn: '匯入資料',
    exportBtn: '匯出',
    tabActive: (n) => `資料庫 (${n})`,
    tabTrash: (n) => `垃圾桶 (${n})`,
    searchPlaceholder: '搜尋標題、作者、主題、筆記、標籤或網址…',
    filterAllVerification: '所有驗證狀態',
    filterAllEvidence: '所有證據強度',
    filterAllOrigin: '所有來源類型',
    emptyTitle: '研究資料庫尚無資料',
    emptyBody: '先存再整理 — 所有欄位皆為選填。可直接匯入檔案、貼上網址或手動新增。',
    emptyTrashBody: '垃圾桶目前是空的。',
    importModalTitle: '匯入研究來源',
    importFilesLabel: '上傳檔案（圖片、PDF、TXT、MD、JSON、CSV）',
    importFilesHint: '原檔會完整保存在本機共用資產庫；文字類檔案會將摘錄存入「原始匯入內容」。',
    importPasteLabel: '貼上網址清單、Markdown 連結、CSV 或 JSON',
    importPastePlaceholder: 'https://example.org/article\n[典藏條目](https://example.org/entry)',
    importActionBtn: '匯入資料庫',
    importDoneToast: (n) => `已匯入 ${n} 筆研究紀錄。`,
    saveBtn: '儲存紀錄',
    cancelBtn: '取消',
    closeBtn: '關閉',
    deleteToTrashBtn: '移至垃圾桶',
    restoreBtn: '復原',
    deletePermanentBtn: '永久刪除',
    editorNewTitle: '新增研究來源',
    editorEditTitle: '研究來源詳情',
    sectionIdentity: '來源基本資料（全部選填）',
    sectionContent: '原始內容與個人筆記',
    sectionRights: '著作權與授權',
    sectionAiReview: 'AI 輔助評估（與原始資料分開儲存）',
    sectionBuddyAccess: '聊天夥伴讀取權限（嚴格手動授權）',
    fieldTitle: '標題',
    fieldSourceUrl: '來源網址',
    fieldSourceName: '來源名稱／館藏機構',
    fieldSourceType: '資料類型',
    fieldAuthor: '作者／創作者',
    fieldPublicationDate: '發布日期',
    fieldPeriodDescribed: '描述時期',
    fieldRegionContext: '地區／脈絡',
    fieldSubject: '主題',
    fieldCategory: '分類',
    fieldFolder: '資料夾／合集',
    fieldTags: '標籤（以逗號分隔）',
    fieldOrigin: '收錄方式',
    fieldVerification: '驗證狀態（由使用者決定）',
    fieldEvidence: '證據強度',
    fieldUserNotes: '個人研究筆記',
    fieldOriginalContent: '原始匯入內容',
    fieldOriginalContentHint: 'AI 評估不會覆寫此欄位。',
    fieldCopyrightStatus: '著作權狀態',
    fieldUsagePermission: '使用權限',
    fieldLicenseDetails: '授權條款說明',
    fieldAttribution: '署名方式',
    evaluateReliabilityBtn: '使用 AI 評估來源可靠度',
    assessCopyrightBtn: '使用 AI 檢視授權資訊',
    evaluatingLabel: '評估中…',
    aiEvaluationHeading: 'AI 來源可靠度評估',
    aiCopyrightHeading: 'AI 著作權／授權風險檢視',
    aiNotVerifiedNotice: 'AI 評估不會覆寫你的原始資料，也不會自動將未驗證來源升級為已驗證。',
    aiNotLegalAdviceNotice: '此為參考性判讀，並非法律建議；請務必向原出處確認授權條款。',
    aiFactsLabel: '已提供資料中陳述的事實',
    aiInterpretationsLabel: 'AI 推論與解讀',
    aiUnknownsLabel: '未知／尚待查證項目',
    aiCaveatsLabel: '限制與潛在衝突',
    aiModelMeta: (model, date) => `模型：${model} · ${date}`,
    aiErrorPrefix: 'AI 評估失敗：',
    buddyAccessHint: '聊天夥伴只能讀取下方你明確勾選的項目，所有項目預設為關閉。',
    buddyAllowRecord: '允許夥伴讀取此紀錄基本中繼資料',
    buddyAllowDocuments: '允許夥伴讀取原始匯入文字內容',
    buddyAllowImages: '允許夥伴參考圖片中繼資料',
    buddyAllowNotes: '允許夥伴讀取你的個人筆記',
    buddyAllowAiEvaluations: '允許夥伴讀取 AI 評估結果',
    buddySharedBadge: '夥伴可讀',
    buddyPrivateBadge: '僅自己可見',
    verificationLabels: {
      unverified: '未驗證',
      needs_review: '待確認',
      verified_by_user: '使用者已驗證',
      disputed: '有爭議',
    },
    evidenceLabels: {
      strong_supporting: '強力佐證',
      well_supported: '證據充足',
      tentative: '暫定／初步',
      unverified: '未驗證',
      conflicting: '證據衝突',
      insufficient_information: '資訊不足',
    },
    copyrightEvalLabels: {
      license_identified: '已辨識明確授權',
      public_domain_needs_verification: '疑似公有領域（需查證）',
      permission_or_attribution_required: '需取得許可或署名',
      potential_restrictions: '可能具使用限制',
      license_unknown: '授權狀態不明',
    },
    originLabels: {
      user_import: '使用者匯入',
      manual_url: '手動網址',
      manual_entry: '手動建立',
      ai_assisted_note: 'AI 輔助筆記',
    },
    bulkSelected: (n) => `已選取 ${n} 筆`,
    bulkAddTags: '新增標籤',
    bulkChangeCategory: '變更分類',
    bulkDeleteTrash: '移至垃圾桶',
    bulkRestore: '復原',
    bulkDeletePerm: '永久刪除',
    selectAllPage: '全選本頁',
    deselectAll: '取消選取',
    pagePrev: '上一頁',
    pageNext: '下一頁',
    pageInfo: (page, totalPages, totalItems) => `第 ${page} / ${totalPages} 頁（${totalItems} 筆）`,
    exportModalTitle: '匯出研究資料庫',
    exportFormatZip: 'ZIP 完整備份（含原檔）',
    exportFormatJson: 'JSON 備份',
    exportFormatCsv: 'CSV 試算表',
    exportFormatMd: 'Markdown 報告',
    exportScopeAll: (n) => `全部紀錄 (${n})`,
    exportScopeFiltered: (n) => `目前篩選 (${n})`,
    exportScopeSelected: (n) => `目前勾選 (${n})`,
    exportNote: '所有匯出格式皆會將「原始使用者資料」與「AI 評估內容」明確區分保存。',
    exportStartBtn: '下載匯出檔',
  },
};

const ZH_CN: ResearchAndBulkCopy = {
  bulk: {
    ...ZH_TW.bulk,
    bulkUploadBtn: '批量上传图片',
    bulkUploadTitle: '批量上传图片',
    bulkUploadHint:
      '原始图片将完整无损地保存在本地 IndexedDB（不会压缩、缩放或修改原文件）。缩略图会另外存储以加快浏览。',
    dropZoneTitle: '拖放图片到此处，或点击选择多个文件',
    dropZoneSubtitle: '支持 JPG、PNG、WebP、GIF、AVIF、SVG、BMP（受控并发队列，可稳定处理 1,000+ 张）',
    addMoreFiles: '继续添加文件',
    pendingCount: (n) => `待导入 ${n} 张`,
    scanningDuplicates: '正在计算 SHA-256 哈希检查重复文件…',
    duplicateBadge: '重复',
    duplicateSummary: (dups, unique) => `${unique} 个新文件 · 检测到 ${dups} 个重复`,
    skipDuplicatesLabel: '跳过与图库或本批次相同的重复文件',
    defaultCategoryLabel: '默认分类（选填）',
    defaultFolderLabel: '文件夹／合集（选填）',
    defaultTagsLabel: '默认标签（以逗号分隔）',
    startImport: (n) => `开始导入 ${n} 个文件`,
    cancelImport: '取消导入',
    importingProgress: (done, total) => `正在导入 ${done} / ${total}`,
    importSummaryTitle: '批量导入完成',
    importSummaryBody: (added, skipped, failed) =>
      `已新增 ${added} 条、跳过重复 ${skipped} 条、失败 ${failed} 条。`,
    failedFilesHeading: '失败文件列表',
    quotaWarningTitle: '浏览器本地存储空间偏低',
    quotaWarningBody: (pct) =>
      `当前本地存储空间已使用 ${pct}%。大量导入前建议先导出 ZIP 完整备份。`,
    quotaEstimateNote: (mb) => `本次选取总容量：约 ${mb} MB`,
    tabActive: (n) => `使用中 (${n})`,
    tabTrash: (n) => `回收站 (${n})`,
    selectPage: '全选本页',
    selectAllMatching: (n) => `全选符合筛选 (${n})`,
    deselectAll: '取消选择',
    selectedCount: (n) => `已选 ${n} 条`,
    scopePage: '当前页面',
    scopeAllMatching: '所有符合筛选项目',
    bulkActionsLabel: '批量操作',
    bulkAddTags: '添加标签',
    bulkRemoveTags: '移除标签',
    bulkChangeCategory: '更改分类',
    bulkMoveFolder: '移至文件夹',
    bulkClearMetadata: '清除元数据',
    bulkDelete: '删除',
    bulkApply: '应用',
    bulkTagsPlaceholder: '标签1, 标签2',
    bulkCategoryPlaceholder: '输入分类名称',
    bulkFolderPlaceholder: '文件夹／合集名称',
    bulkClearConfirmTitle: '确认清除所选元数据？',
    bulkClearConfirmBody: (n) =>
      `请选择要从 ${n} 条记录中清除的字段，本地文件不会被删除。`,
    bulkClearFieldTags: '标签',
    bulkClearFieldCategory: '分类',
    bulkClearFieldFolder: '文件夹／合集',
    bulkClearFieldNotes: '备注',
    bulkUpdatedToast: (n) => `已更新 ${n} 条记录。`,
    undoToast: (n) => `已将 ${n} 条记录移至回收站。`,
    undoBtn: '撤销',
    deleteModalTitle: (n) => `删除所选的 ${n} 条记录`,
    deleteMoveToTrash: '移至回收站（推荐）',
    deleteMoveToTrashHint: '可随时从“回收站”恢复，本地原文件安全保留。',
    deleteKeepFile: '移除记录并保留本地文件',
    deleteKeepFileHint: '记录移至回收站，但原始资产仍保留在本地资产库中。',
    deletePermanent: '永久删除记录与未共享的本地文件',
    deletePermanentHint: '无法撤销。若文件仍被其他记录或 AI 研究库引用，将自动保留。',
    sharedAssetWarning: (n) =>
      `检测到 ${n} 个文件正被其他记录或研究库共享，这些文件将被保留。`,
    confirmDeleteBtn: '确认执行',
    trashBanner: '回收站中的记录会持久保存，直到你恢复或永久删除。',
    restoreSelected: '恢复所选',
    permanentDeleteSelected: '永久删除',
    emptyTrashBtn: '清空回收站',
    emptyTrashConfirm: (n) =>
      `确定永久删除回收站中的 ${n} 条记录？仍被共用的文件会保留。`,
    trashedOn: '删除时间',
    detachedBadge: '已保留原文件',
    folderFilterAll: '所有文件夹',
    fieldFolder: '文件夹／合集',
    fieldFolderPlaceholder: '例：文艺复兴建筑参考',
    pagePrev: '上一页',
    pageNext: '下一页',
    pageInfo: (page, totalPages, totalItems) => `第 ${page} / ${totalPages} 页（共 ${totalItems} 条）`,
    exportModalTitle: '导出与备份参考资料',
    exportScopeLabel: '导出范围',
    exportScopeAll: (n) => `全部收藏 (${n})`,
    exportScopeFiltered: (n) => `当前筛选 (${n})`,
    exportScopeSelected: (n) => `已选项目 (${n})`,
    exportFormatLabel: '格式',
    exportFormatZip: 'ZIP 完整备份',
    exportFormatZipHint: '包含所有字段、标签、关联与无损原始图片／文件。',
    exportFormatJson: 'JSON 备份',
    exportFormatJsonHint: '单文件可移植 JSON（含内嵌附件），支持完整还原。',
    exportFormatCsv: 'CSV 表格',
    exportFormatCsvHint: '仅元数据与备注（不含二进制图片原文件）。',
    exportFormatMd: 'Markdown 文档',
    exportFormatMdHint: '适合阅读的来源清单与备注（不含图片原文件）。',
    exportStartBtn: '下载导出文件',
    exportDoneToast: (name) => `已导出 ${name}`,
    originalPreservedNote: '原文件未修改',
    noImageMatches: '已跳过不支持的文件',
  },
  research: {
    ...ZH_TW.research,
    title: 'AI 研究资料库',
    subtitle: 'AI 模式专用：管理导入来源、核验笔记与谨慎的 AI 辅助评估。',
    aiBadge: 'AI 模式',
    webSearchBannerTitle: '未配置外部网络搜索服务',
    webSearchBannerBody:
      '本地模型（Ollama / LM Studio）无法直接浏览网页。请导入文章、PDF、TXT、JSON、CSV、网址或图片进行 AI 辅助审阅。',
    newRecordBtn: '新建来源',
    importBtn: '导入资料',
    exportBtn: '导出',
    tabActive: (n) => `资料库 (${n})`,
    tabTrash: (n) => `回收站 (${n})`,
    searchPlaceholder: '搜索标题、作者、主题、笔记、标签或网址…',
    emptyTitle: '研究资料库尚无数据',
    emptyBody: '先存后整理 — 所有字段均为选填。',
    emptyTrashBody: '回收站为空。',
    importModalTitle: '导入研究来源',
    importFilesLabel: '上传文件（图片、PDF、TXT、MD、JSON、CSV）',
    importFilesHint: '原文件保存在本地共享资产库；文本类摘录将写入“原始导入内容”。',
    importPasteLabel: '粘贴网址列表、Markdown 链接、CSV 或 JSON',
    importActionBtn: '导入资料库',
    importDoneToast: (n) => `已导入 ${n} 条研究记录。`,
    saveBtn: '保存记录',
    closeBtn: '关闭',
    deleteToTrashBtn: '移至回收站',
    restoreBtn: '恢复',
    deletePermanentBtn: '永久删除',
    editorNewTitle: '新建研究来源',
    editorEditTitle: '研究来源详情',
    sectionIdentity: '来源基本信息（全部选填）',
    sectionContent: '原始内容与个人笔记',
    sectionRights: '版权与授权',
    sectionAiReview: 'AI 辅助评估（与原始数据分离存储）',
    sectionBuddyAccess: '聊天伙伴读取权限（严格手动授权）',
    evaluateReliabilityBtn: '使用 AI 评估来源可靠度',
    assessCopyrightBtn: '使用 AI 检视授权信息',
    aiNotVerifiedNotice: 'AI 评估不会覆盖原始数据，也不会自动将未验证来源标为已验证。',
    aiNotLegalAdviceNotice: '仅供参考，不构成法律建议。',
    buddyAccessHint: '聊天伙伴只能读取下方明确启用的内容，全部默认关闭。',
    buddySharedBadge: '伙伴可读',
    buddyPrivateBadge: '仅自己可见',
    exportModalTitle: '导出研究资料库',
    exportNote: '所有导出格式均会明确区分“原始用户数据”与“AI 评估内容”。',
    exportStartBtn: '下载导出文件',
  },
};

const JA: ResearchAndBulkCopy = {
  bulk: {
    bulkUploadBtn: '画像を一括アップロード',
    bulkUploadTitle: '画像の一括アップロード',
    bulkUploadHint:
      '元の画像は圧縮・リサイズせず、そのままローカル IndexedDB に保存します。サムネイルは閲覧高速化のため別に保存します。',
    dropZoneTitle: 'ここに画像をドロップ、またはクリックして選択',
    dropZoneSubtitle: 'JPG / PNG / WebP / GIF / AVIF / SVG / BMP 対応（1,000件以上でも安定処理）',
    addMoreFiles: 'ファイルを追加',
    pendingCount: (n) => `待機中 ${n} 件`,
    removeFile: '削除',
    scanningDuplicates: 'SHA-256 ハッシュで重複を確認中…',
    duplicateBadge: '重複',
    duplicateSummary: (dups, unique) => `新規 ${unique} 件 · 重複 ${dups} 件`,
    skipDuplicatesLabel: '既存または同一バッチ内の重複ファイルをスキップ',
    defaultCategoryLabel: '既定カテゴリ（任意）',
    defaultFolderLabel: 'フォルダ／コレクション（任意）',
    defaultTagsLabel: '既定タグ（カンマ区切り）',
    startImport: (n) => `${n} 件をインポート`,
    cancelImport: 'キャンセル',
    importingProgress: (done, total) => `インポート中 ${done} / ${total}`,
    importSummaryTitle: '一括インポート完了',
    importSummaryBody: (added, skipped, failed) =>
      `追加 ${added} 件、重複スキップ ${skipped} 件、失敗 ${failed} 件。`,
    failedFilesHeading: '失敗したファイル',
    quotaWarningTitle: 'ローカル保存容量が少なくなっています',
    quotaWarningBody: (pct) =>
      `保存領域の使用率は ${pct}% です。大量インポート前に ZIP バックアップを推奨します。`,
    quotaEstimateNote: (mb) => `選択合計サイズ: 約 ${mb} MB`,
    tabActive: (n) => `有効 (${n})`,
    tabTrash: (n) => `ゴミ箱 (${n})`,
    selectPage: 'このページを選択',
    selectAllMatching: (n) => `絞り込み結果を全選択 (${n})`,
    deselectAll: '選択解除',
    selectedCount: (n) => `${n} 件選択中`,
    scopePage: '表示ページ',
    scopeAllMatching: '絞り込み一致全体',
    bulkActionsLabel: '一括操作',
    bulkAddTags: 'タグ追加',
    bulkRemoveTags: 'タグ削除',
    bulkChangeCategory: 'カテゴリ変更',
    bulkMoveFolder: 'フォルダ移動',
    bulkClearMetadata: 'メタデータ消去',
    bulkDelete: '削除',
    bulkApply: '適用',
    bulkTagsPlaceholder: 'タグ1, タグ2',
    bulkCategoryPlaceholder: 'カテゴリ名',
    bulkFolderPlaceholder: 'フォルダ名',
    bulkClearConfirmTitle: '選択したメタデータを消去しますか？',
    bulkClearConfirmBody: (n) =>
      `${n} 件から消去する項目を選んでください。ローカルファイルは保持されます。`,
    bulkClearFieldTags: 'タグ',
    bulkClearFieldCategory: 'カテゴリ',
    bulkClearFieldFolder: 'フォルダ／コレクション',
    bulkClearFieldNotes: 'メモ',
    bulkUpdatedToast: (n) => `${n} 件を更新しました。`,
    undoToast: (n) => `${n} 件をゴミ箱に移動しました。`,
    undoBtn: '元に戻す',
    deleteModalTitle: (n) => `${n} 件の削除方法を選択`,
    deleteMoveToTrash: 'ゴミ箱へ移動（推奨）',
    deleteMoveToTrashHint: 'ゴミ箱から復元可能。元ファイルも保持されます。',
    deleteKeepFile: '記録のみ削除しローカルファイルを保持',
    deleteKeepFileHint: '記録をゴミ箱へ移しつつ、元ファイル資産を残します。',
    deletePermanent: '記録と未共有のローカルファイルを完全削除',
    deletePermanentHint: '元に戻せません。他記録や研究ライブラリと共有中のファイルは安全に保持されます。',
    sharedAssetWarning: (n) =>
      `${n} 件のファイルは他記録または研究ライブラリで共有中のため削除されません。`,
    confirmDeleteBtn: '実行する',
    trashBanner: 'ゴミ箱の項目は復元または完全削除するまでローカルに保持されます。',
    restoreSelected: '選択を復元',
    permanentDeleteSelected: '完全削除',
    emptyTrashBtn: 'ゴミ箱を空にする',
    emptyTrashConfirm: (n) => `ゴミ箱の ${n} 件を完全削除しますか？共有ファイルは保持されます。`,
    trashedOn: '削除日',
    detachedBadge: '元ファイル保持中',
    folderFilterAll: 'すべてのフォルダ',
    fieldFolder: 'フォルダ／コレクション',
    fieldFolderPlaceholder: '例: ルネサンス建築',
    pagePrev: '前へ',
    pageNext: '次へ',
    pageInfo: (page, totalPages, totalItems) => `${page} / ${totalPages} ページ（全 ${totalItems} 件）`,
    exportModalTitle: 'エクスポート＆バックアップ',
    exportScopeLabel: '対象範囲',
    exportScopeAll: (n) => `全体 (${n})`,
    exportScopeFiltered: (n) => `絞り込み結果 (${n})`,
    exportScopeSelected: (n) => `選択中 (${n})`,
    exportFormatLabel: '形式',
    exportFormatZip: 'ZIP 完全バックアップ',
    exportFormatZipHint: 'メタデータ・タグ・関連と無加工の元ファイルを含みます。',
    exportFormatJson: 'JSON バックアップ',
    exportFormatJsonHint: '単一ファイルで復元可能な JSON（バイナリ同梱）。',
    exportFormatCsv: 'CSV スプレッドシート',
    exportFormatCsvHint: 'メタデータとメモのみ（画像本体は含みません）。',
    exportFormatMd: 'Markdown ドキュメント',
    exportFormatMdHint: '閲覧用の出典リストとメモ（画像本体は含みません）。',
    exportStartBtn: 'ダウンロード',
    exportDoneToast: (name) => `${name} を書き出しました`,
    originalPreservedNote: '元ファイルを無変更で保存',
    noImageMatches: '非対応ファイルをスキップしました',
  },
  research: {
    title: 'AI 研究ライブラリ',
    subtitle: 'AI モード専用：インポートした出典資料・確認メモ・慎重な AI 評価を管理します。',
    aiBadge: 'AI モード',
    webSearchBannerTitle: '外部 Web 検索プロバイダーは未設定です',
    webSearchBannerBody:
      'ローカルモデル（Ollama / LM Studio）は Web を閲覧できません。記事・PDF・TXT・JSON・CSV・URL・画像を取り込んで AI でレビューしてください。',
    newRecordBtn: '新規出典',
    importBtn: '資料を取り込む',
    exportBtn: 'エクスポート',
    tabActive: (n) => `ライブラリ (${n})`,
    tabTrash: (n) => `ゴミ箱 (${n})`,
    searchPlaceholder: 'タイトル・著者・主題・メモ・タグ・URL を検索…',
    filterAllVerification: 'すべての確認状態',
    filterAllEvidence: 'すべての根拠強度',
    filterAllOrigin: 'すべての取り込み元',
    emptyTitle: '研究ライブラリは空です',
    emptyBody: 'まず保存して後から整理 — すべての項目は任意です。',
    emptyTrashBody: 'ゴミ箱は空です。',
    importModalTitle: '研究資料を取り込む',
    importFilesLabel: 'ファイルをアップロード（画像 / PDF / TXT / MD / JSON / CSV）',
    importFilesHint: '元ファイルは共有資産ストアに無加工保存され、テキスト抜粋が「元の取り込み内容」に入ります。',
    importPasteLabel: 'URL リスト・Markdown リンク・CSV・JSON を貼り付け',
    importPastePlaceholder: 'https://example.org/article',
    importActionBtn: 'ライブラリに取り込む',
    importDoneToast: (n) => `${n} 件を取り込みました。`,
    saveBtn: '保存',
    cancelBtn: 'キャンセル',
    closeBtn: '閉じる',
    deleteToTrashBtn: 'ゴミ箱へ移動',
    restoreBtn: '復元',
    deletePermanentBtn: '完全削除',
    editorNewTitle: '新規研究資料',
    editorEditTitle: '研究資料の詳細',
    sectionIdentity: '出典情報（すべて任意）',
    sectionContent: '元コンテンツと個人メモ',
    sectionRights: '著作権・ライセンス',
    sectionAiReview: 'AI 補助評価（元データと分離保存）',
    sectionBuddyAccess: 'バディ読み取り権限（明示的なオプトインのみ）',
    fieldTitle: 'タイトル',
    fieldSourceUrl: '出典 URL',
    fieldSourceName: '出典元・機関',
    fieldSourceType: '種類',
    fieldAuthor: '著者・制作者',
    fieldPublicationDate: '公開日',
    fieldPeriodDescribed: '対象時代',
    fieldRegionContext: '地域・文脈',
    fieldSubject: '主題',
    fieldCategory: 'カテゴリ',
    fieldFolder: 'フォルダ／コレクション',
    fieldTags: 'タグ（カンマ区切り）',
    fieldOrigin: '取り込み元',
    fieldVerification: '確認状態（ユーザー管理）',
    fieldEvidence: '根拠強度',
    fieldUserNotes: '個人メモ',
    fieldOriginalContent: '元の取り込み内容',
    fieldOriginalContentHint: 'AI 評価でこの欄が上書きされることはありません。',
    fieldCopyrightStatus: '著作権状態',
    fieldUsagePermission: '利用許諾',
    fieldLicenseDetails: 'ライセンス詳細',
    fieldAttribution: 'クレジット表記',
    evaluateReliabilityBtn: 'AI で信頼性を評価',
    assessCopyrightBtn: 'AI で権利情報を確認',
    evaluatingLabel: '評価中…',
    aiEvaluationHeading: 'AI 出典信頼性評価',
    aiCopyrightHeading: 'AI 著作権・ライセンス確認',
    aiNotVerifiedNotice: 'AI 評価は元データを上書きせず、未確認資料を自動的に確認済みにしません。',
    aiNotLegalAdviceNotice: '法的助言ではありません。原典のライセンス条件を必ず確認してください。',
    aiFactsLabel: '提示資料に基づく事実',
    aiInterpretationsLabel: 'AI による解釈',
    aiUnknownsLabel: '不明・要確認項目',
    aiCaveatsLabel: '注意点・矛盾',
    aiModelMeta: (model, date) => `モデル: ${model} · ${date}`,
    aiErrorPrefix: 'AI 評価に失敗しました:',
    buddyAccessHint: 'バディは下で許可した項目のみ参照できます（初期値はすべてオフ）。',
    buddyAllowRecord: '基本メタデータの参照を許可',
    buddyAllowDocuments: '取り込み文書テキストの参照を許可',
    buddyAllowImages: '画像メタデータの参照を許可',
    buddyAllowNotes: '個人メモの参照を許可',
    buddyAllowAiEvaluations: 'AI 評価の参照を許可',
    buddySharedBadge: 'バディ許可済',
    buddyPrivateBadge: '非公開',
    verificationLabels: {
      unverified: '未確認',
      needs_review: '要確認',
      verified_by_user: 'ユーザー確認済',
      disputed: '異論・疑義あり',
    },
    evidenceLabels: {
      strong_supporting: '強力な根拠',
      well_supported: '十分な根拠',
      tentative: '暫定',
      unverified: '未確認',
      conflicting: '矛盾あり',
      insufficient_information: '情報不足',
    },
    copyrightEvalLabels: {
      license_identified: 'ライセンス確認',
      public_domain_needs_verification: 'パブリックドメイン（要確認）',
      permission_or_attribution_required: '許諾またはクレジットが必要',
      potential_restrictions: '制限の可能性あり',
      license_unknown: 'ライセンス不明',
    },
    originLabels: {
      user_import: 'ユーザー取り込み',
      manual_url: '手動 URL',
      manual_entry: '手動入力',
      ai_assisted_note: 'AI 補助メモ',
    },
    bulkSelected: (n) => `${n} 件選択中`,
    bulkAddTags: 'タグ追加',
    bulkChangeCategory: 'カテゴリ変更',
    bulkDeleteTrash: 'ゴミ箱へ',
    bulkRestore: '復元',
    bulkDeletePerm: '完全削除',
    selectAllPage: 'ページ選択',
    deselectAll: '解除',
    pagePrev: '前へ',
    pageNext: '次へ',
    pageInfo: (page, totalPages, totalItems) => `${page} / ${totalPages}（${totalItems} 件）`,
    exportModalTitle: '研究ライブラリをエクスポート',
    exportFormatZip: 'ZIP バックアップ（元ファイル同梱）',
    exportFormatJson: 'JSON バックアップ',
    exportFormatCsv: 'CSV',
    exportFormatMd: 'Markdown レポート',
    exportScopeAll: (n) => `すべて (${n})`,
    exportScopeFiltered: (n) => `絞り込み (${n})`,
    exportScopeSelected: (n) => `選択中 (${n})`,
    exportNote: 'すべての形式で、元のユーザーデータと AI 評価を明確に分けて出力します。',
    exportStartBtn: 'ダウンロード',
  },
};

const KO: ResearchAndBulkCopy = {
  bulk: {
    bulkUploadBtn: '이미지 일괄 업로드',
    bulkUploadTitle: '이미지 일괄 업로드',
    bulkUploadHint:
      '원본 이미지는 압축·리사이즈 없이 로컬 IndexedDB에 그대로 저장되며, 빠른 탐색을 위해 썸네일은 별도로 저장됩니다.',
    dropZoneTitle: '여기에 이미지를 드롭하거나 클릭해 선택하세요',
    dropZoneSubtitle: 'JPG, PNG, WebP, GIF, AVIF, SVG, BMP 지원 (1,000장 이상 안정 처리)',
    addMoreFiles: '파일 추가',
    pendingCount: (n) => `${n}개 대기 중`,
    removeFile: '제거',
    scanningDuplicates: 'SHA-256 해시로 중복 확인 중…',
    duplicateBadge: '중복',
    duplicateSummary: (dups, unique) => `신규 ${unique}개 · 중복 ${dups}개`,
    skipDuplicatesLabel: '이미 있거나 현재 배치 내 중복 파일 건너뛰기',
    defaultCategoryLabel: '기본 카테고리 (선택)',
    defaultFolderLabel: '폴더 / 컬렉션 (선택)',
    defaultTagsLabel: '기본 태그 (쉼표로 구분)',
    startImport: (n) => `${n}개 가져오기`,
    cancelImport: '취소',
    importingProgress: (done, total) => `가져오는 중 ${done} / ${total}`,
    importSummaryTitle: '일괄 가져오기 완료',
    importSummaryBody: (added, skipped, failed) =>
      `추가 ${added}건, 중복 건너뜀 ${skipped}건, 실패 ${failed}건.`,
    failedFilesHeading: '실패한 파일',
    quotaWarningTitle: '브라우저 저장 공간이 부족합니다',
    quotaWarningBody: (pct) =>
      `현재 저장소 사용률은 ${pct}%입니다. 대량 업로드 전에 ZIP 백업을 권장합니다.`,
    quotaEstimateNote: (mb) => `선택 용량: 약 ${mb} MB`,
    tabActive: (n) => `활성 (${n})`,
    tabTrash: (n) => `휴지통 (${n})`,
    selectPage: '페이지 선택',
    selectAllMatching: (n) => `필터 일치 전체 선택 (${n})`,
    deselectAll: '선택 해제',
    selectedCount: (n) => `${n}개 선택됨`,
    scopePage: '현재 페이지',
    scopeAllMatching: '필터 일치 전체',
    bulkActionsLabel: '일괄 작업',
    bulkAddTags: '태그 추가',
    bulkRemoveTags: '태그 제거',
    bulkChangeCategory: '카테고리 변경',
    bulkMoveFolder: '폴더 이동',
    bulkClearMetadata: '메타데이터 지우기',
    bulkDelete: '삭제',
    bulkApply: '적용',
    bulkTagsPlaceholder: '태그1, 태그2',
    bulkCategoryPlaceholder: '카테고리 이름',
    bulkFolderPlaceholder: '폴더 이름',
    bulkClearConfirmTitle: '선택한 메타데이터를 지울까요?',
    bulkClearConfirmBody: (n) =>
      `${n}개 항목에서 비울 필드를 선택하세요. 로컬 파일은 유지됩니다.`,
    bulkClearFieldTags: '태그',
    bulkClearFieldCategory: '카테고리',
    bulkClearFieldFolder: '폴더 / 컬렉션',
    bulkClearFieldNotes: '메모',
    bulkUpdatedToast: (n) => `${n}개 항목을 업데이트했습니다.`,
    undoToast: (n) => `${n}개 항목을 휴지통으로 이동했습니다.`,
    undoBtn: '실행 취소',
    deleteModalTitle: (n) => `${n}개 항목 삭제`,
    deleteMoveToTrash: '휴지통으로 이동 (권장)',
    deleteMoveToTrashHint: '휴지통에서 복원 가능하며 원본 파일이 유지됩니다.',
    deleteKeepFile: '기록만 삭제하고 로컬 파일 유지',
    deleteKeepFileHint: '기록은 휴지통으로 이동하고 로컬 파일 자산은 유지합니다.',
    deletePermanent: '기록과 미공유 로컬 파일 영구 삭제',
    deletePermanentHint: '되돌릴 수 없습니다. 다른 기록이나 연구 라이브러리에서 공유 중인 파일은 안전하게 보존됩니다.',
    sharedAssetWarning: (n) =>
      `${n}개 파일이 다른 기록이나 연구 라이브러리와 공유 중이므로 삭제되지 않습니다.`,
    confirmDeleteBtn: '확인',
    trashBanner: '휴지통 항목은 복원하거나 영구 삭제할 때까지 로컬에 보존됩니다.',
    restoreSelected: '선택 복원',
    permanentDeleteSelected: '영구 삭제',
    emptyTrashBtn: '휴지통 비우기',
    emptyTrashConfirm: (n) => `휴지통의 ${n}개 항목을 영구 삭제할까요? 공유 파일은 유지됩니다.`,
    trashedOn: '삭제일',
    detachedBadge: '원본 유지됨',
    folderFilterAll: '모든 폴더',
    fieldFolder: '폴더 / 컬렉션',
    fieldFolderPlaceholder: '예: 르네상스 건축',
    pagePrev: '이전',
    pageNext: '다음',
    pageInfo: (page, totalPages, totalItems) => `${page} / ${totalPages} 페이지 (총 ${totalItems}개)`,
    exportModalTitle: '내보내기 및 백업',
    exportScopeLabel: '범위',
    exportScopeAll: (n) => `전체 (${n})`,
    exportScopeFiltered: (n) => `현재 필터 (${n})`,
    exportScopeSelected: (n) => `선택 항목 (${n})`,
    exportFormatLabel: '형식',
    exportFormatZip: 'ZIP 전체 백업',
    exportFormatZipHint: '메타데이터, 태그, 관계 및 원본 이미지/파일 포함.',
    exportFormatJson: 'JSON 백업',
    exportFormatJsonHint: '복원 가능한 단일 JSON 파일(바이너리 포함).',
    exportFormatCsv: 'CSV 스프레드시트',
    exportFormatCsvHint: '메타데이터와 메모만 포함(원본 이미지 제외).',
    exportFormatMd: 'Markdown 문서',
    exportFormatMdHint: '읽기용 출처 목록 및 메모(원본 이미지 제외).',
    exportStartBtn: '다운로드',
    exportDoneToast: (name) => `${name} 내보내기 완료`,
    originalPreservedNote: '원본 파일 무손실 보존',
    noImageMatches: '지원하지 않는 파일 건너뜀',
  },
  research: {
    title: 'AI 연구 라이브러리',
    subtitle: 'AI 모드 전용: 가져온 출처 자료, 검증 메모, 신중한 AI 보조 평가를 관리합니다.',
    aiBadge: 'AI 모드',
    webSearchBannerTitle: '외부 웹 검색 제공자가 설정되지 않았습니다',
    webSearchBannerBody:
      '로컬 모델(Ollama / LM Studio)은 웹을 탐색할 수 없습니다. 문서, PDF, TXT, JSON, CSV, URL 또는 이미지를 가져와 AI로 검토하세요.',
    newRecordBtn: '새 출처',
    importBtn: '자료 가져오기',
    exportBtn: '내보내기',
    tabActive: (n) => `라이브러리 (${n})`,
    tabTrash: (n) => `휴지통 (${n})`,
    searchPlaceholder: '제목, 저자, 주제, 메모, 태그, URL 검색…',
    filterAllVerification: '모든 검증 상태',
    filterAllEvidence: '모든 근거 수준',
    filterAllOrigin: '모든 출처 유형',
    emptyTitle: '연구 라이브러리가 비어 있습니다',
    emptyBody: '먼저 저장하고 나중에 정리하세요 — 모든 필드는 선택 사항입니다.',
    emptyTrashBody: '휴지통이 비어 있습니다.',
    importModalTitle: '연구 자료 가져오기',
    importFilesLabel: '파일 업로드 (이미지, PDF, TXT, MD, JSON, CSV)',
    importFilesHint: '원본 파일은 공유 자산 저장소에 그대로 보존되며 텍스트 발췌본은 원본 내용에 저장됩니다.',
    importPasteLabel: 'URL 목록, Markdown 링크, CSV, JSON 붙여넣기',
    importPastePlaceholder: 'https://example.org/article',
    importActionBtn: '라이브러리에 추가',
    importDoneToast: (n) => `${n}개 연구 기록을 가져왔습니다.`,
    saveBtn: '저장',
    cancelBtn: '취소',
    closeBtn: '닫기',
    deleteToTrashBtn: '휴지통으로 이동',
    restoreBtn: '복원',
    deletePermanentBtn: '영구 삭제',
    editorNewTitle: '새 연구 출처',
    editorEditTitle: '연구 출처 상세',
    sectionIdentity: '출처 정보 (모두 선택 사항)',
    sectionContent: '원본 내용 및 메모',
    sectionRights: '저작권 및 라이선스',
    sectionAiReview: 'AI 보조 평가 (원본과 분리 저장)',
    sectionBuddyAccess: '버디 읽기 권한 (명시적 허용 전용)',
    fieldTitle: '제목',
    fieldSourceUrl: '출처 URL',
    fieldSourceName: '출처명 / 기관',
    fieldSourceType: '유형',
    fieldAuthor: '저자 / 제작자',
    fieldPublicationDate: '게시일',
    fieldPeriodDescribed: '대상 시기',
    fieldRegionContext: '지역 / 맥락',
    fieldSubject: '주제',
    fieldCategory: '카테고리',
    fieldFolder: '폴더 / 컬렉션',
    fieldTags: '태그 (쉼표로 구분)',
    fieldOrigin: '등록 방식',
    fieldVerification: '검증 상태 (사용자 제어)',
    fieldEvidence: '근거 강도',
    fieldUserNotes: '개인 메모',
    fieldOriginalContent: '원본 가져오기 내용',
    fieldOriginalContentHint: 'AI 평가가 이 내용을 덮어쓰지 않습니다.',
    fieldCopyrightStatus: '저작권 상태',
    fieldUsagePermission: '사용 권한',
    fieldLicenseDetails: '라이선스 상세',
    fieldAttribution: '출처 표기',
    evaluateReliabilityBtn: 'AI 신뢰도 평가',
    assessCopyrightBtn: 'AI 저작권 검토',
    evaluatingLabel: '평가 중…',
    aiEvaluationHeading: 'AI 출처 신뢰도 평가',
    aiCopyrightHeading: 'AI 저작권/라이선스 검토',
    aiNotVerifiedNotice: 'AI 평가는 원본 필드를 덮어쓰지 않으며 미검증 자료를 자동으로 검증됨으로 올리지 않습니다.',
    aiNotLegalAdviceNotice: '법률 자문이 아닙니다. 원출처의 라이선스 조건을 직접 확인하세요.',
    aiFactsLabel: '제공 자료에 명시된 사실',
    aiInterpretationsLabel: 'AI 해석',
    aiUnknownsLabel: '미확인 / 검증 필요',
    aiCaveatsLabel: '주의 및 상충 사항',
    aiModelMeta: (model, date) => `모델: ${model} · ${date}`,
    aiErrorPrefix: 'AI 평가 실패:',
    buddyAccessHint: '버디는 아래에서 직접 허용한 항목만 읽을 수 있습니다(기본값 모두 꺼짐).',
    buddyAllowRecord: '기본 메타데이터 읽기 허용',
    buddyAllowDocuments: '가져온 문서 텍스트 읽기 허용',
    buddyAllowImages: '이미지 메타데이터 참조 허용',
    buddyAllowNotes: '개인 메모 읽기 허용',
    buddyAllowAiEvaluations: 'AI 평가 읽기 허용',
    buddySharedBadge: '버디 허용됨',
    buddyPrivateBadge: '비공개',
    verificationLabels: {
      unverified: '미검증',
      needs_review: '검토 필요',
      verified_by_user: '사용자 검증됨',
      disputed: '논쟁 있음',
    },
    evidenceLabels: {
      strong_supporting: '강력한 근거',
      well_supported: '충분한 근거',
      tentative: '잠정',
      unverified: '미검증',
      conflicting: '상충됨',
      insufficient_information: '정보 부족',
    },
    copyrightEvalLabels: {
      license_identified: '라이선스 확인됨',
      public_domain_needs_verification: '퍼블릭 도메인(확인 필요)',
      permission_or_attribution_required: '허가 또는 출처 표기 필요',
      potential_restrictions: '제한 가능성 있음',
      license_unknown: '라이선스 미상',
    },
    originLabels: {
      user_import: '사용자 가져오기',
      manual_url: '수동 URL',
      manual_entry: '수동 입력',
      ai_assisted_note: 'AI 보조 메모',
    },
    bulkSelected: (n) => `${n}개 선택됨`,
    bulkAddTags: '태그 추가',
    bulkChangeCategory: '카테고리 변경',
    bulkDeleteTrash: '휴지통으로',
    bulkRestore: '복원',
    bulkDeletePerm: '영구 삭제',
    selectAllPage: '페이지 선택',
    deselectAll: '해제',
    pagePrev: '이전',
    pageNext: '다음',
    pageInfo: (page, totalPages, totalItems) => `${page} / ${totalPages} (${totalItems})`,
    exportModalTitle: '연구 라이브러리 내보내기',
    exportFormatZip: 'ZIP 백업 (원본 포함)',
    exportFormatJson: 'JSON 백업',
    exportFormatCsv: 'CSV',
    exportFormatMd: 'Markdown 보고서',
    exportScopeAll: (n) => `전체 (${n})`,
    exportScopeFiltered: (n) => `필터 (${n})`,
    exportScopeSelected: (n) => `선택 (${n})`,
    exportNote: '모든 내보내기 형식에서 원본 사용자 데이터와 AI 평가가 명확히 구분됩니다.',
    exportStartBtn: '다운로드',
  },
};

export function getResearchAndBulkCopy(lang: AppLanguage): ResearchAndBulkCopy {
  switch (lang) {
    case 'zh-TW':
      return ZH_TW;
    case 'zh-CN':
      return ZH_CN;
    case 'ja':
      return JA;
    case 'ko':
      return KO;
    default:
      return EN;
  }
}
