import { AppLanguage } from '../types/models';

export interface BulkImportWizardCopy {
  openBtn: string;
  title: string;
  subtitle: string;
  stepInput: string;
  stepPreview: string;
  stepOptions: string;
  stepProgress: string;
  stepResults: string;
  dropHint: string;
  pickFiles: string;
  pickFolder: string;
  selectedFilesCount: (n: number) => string;
  clearFiles: string;
  scanningPlan: string;
  buildPreviewBtn: string;
  backBtn: string;
  closeBtn: string;
  startImportBtn: (n: number) => string;
  cancelBtn: string;
  doneBtn: string;
  destinationLabel: string;
  destTracker: string;
  destResearch: string;
  duplicatePolicyLabel: string;
  dupSkip: string;
  dupSkipHint: string;
  dupKeepBoth: string;
  dupKeepBothHint: string;
  dupUpdate: string;
  dupUpdateHint: string;
  flattenFoldersLabel: string;
  flattenFoldersHint: string;
  defaultFolderLabel: string;
  defaultCategoryLabel: string;
  defaultTagsLabel: string;
  previewSummaryFormats: string;
  previewTotalRecords: string;
  previewValid: string;
  previewInvalid: string;
  previewDuplicates: string;
  previewFolders: string;
  previewAttachments: string;
  attMatchedExisting: string;
  attMatchedInBatch: string;
  attNewBinary: string;
  attMissing: string;
  nativeMdBannerTitle: string;
  nativeMdDeclared: string;
  nativeMdParsed: string;
  nativeMdExpectedDest: string;
  nativeMdMismatch: string;
  nativeBackupNoticeTitle: string;
  nativeBackupNoticeBody: string;
  securityRejectTitle: string;
  permissionPreserveNote: string;
  progressStatusImporting: (done: number, total: number) => string;
  progressStatusCancelled: string;
  progressStatusCompleted: string;
  progressStatusPartial: string;
  progressStatusFailed: string;
  resultSucceeded: string;
  resultCreated: string;
  resultUpdated: string;
  resultSkipped: string;
  resultInvalid: string;
  resultFailed: string;
  exportErrorsCsv: string;
  exportErrorsJson: string;
  errorListTitle: string;
  folderFilterAll: string;
  folderFilterUnfiled: string;
}

export interface MigrationModalCopy {
  openBtn: string;
  title: string;
  subtitle: string;
  tabMigrate: string;
  tabHistory: string;
  directionLabel: string;
  dirTrackerToResearch: string;
  dirResearchToTracker: string;
  scopeLabel: string;
  scopeSelected: (n: number) => string;
  scopeFiltered: (n: number) => string;
  scopeAll: (n: number) => string;
  flattenFoldersLabel: string;
  duplicatePolicyLabel: string;
  dupSkip: string;
  dupUpdate: string;
  dupKeepBoth: string;
  antiAiBannerTitle: string;
  antiAiBannerBody: string;
  copyFirstNotice: string;
  fieldMatrixTitle: string;
  matrixDirect: string;
  matrixExtras: string;
  matrixExcluded: string;
  previewCountLabel: (n: number) => string;
  previewCreate: string;
  previewUpdate: string;
  previewSkip: string;
  previewAssetsReused: string;
  confirmCheckbox: string;
  executeBtn: (n: number) => string;
  executingLabel: string;
  verifyTitle: string;
  verifyOk: string;
  verifyFailed: string;
  verifyCounts: (expected: number, actual: number) => string;
  verifyTimestamps: string;
  verifyAssets: string;
  verifyExcludedAi: string;
  verifyBuddyOff: string;
  trashCleanupTitle: string;
  trashCleanupBody: (n: number) => string;
  trashCleanupConfirmBtn: string;
  trashCleanupDone: (n: number) => string;
  historyEmpty: string;
  historyRetentionNote: string;
  historyClearBtn: string;
  historyClearConfirm: string;
  rollbackBtn: string;
  rollbackConfirm: string;
  rollbackProtectedNote: (n: number) => string;
  rollbackSummary: (deleted: number, restored: number, skipped: number) => string;
  closeBtn: string;
  statusCompleted: string;
  statusPartial: string;
  statusRolledBack: string;
  statusPartiallyRolledBack: string;
  batchMeta: (created: number, updated: number, skipped: number, failed: number) => string;
  selectAllResearch: string;
  deselectAllResearch: string;
}

export interface BulkAndMigrationCopy {
  importWizard: BulkImportWizardCopy;
  migration: MigrationModalCopy;
}

const EN: BulkAndMigrationCopy = {
  importWizard: {
    openBtn: 'Bulk Import',
    title: 'Bulk Import Wizard',
    subtitle: 'Import files, folders, ZIP archives, CSV, JSON, and native Markdown exports safely with preview and error isolation.',
    stepInput: 'Input',
    stepPreview: 'Preview',
    stepOptions: 'Options',
    stepProgress: 'Progress',
    stepResults: 'Results',
    dropHint: 'Drop files, folders, or ZIP archives here. Native Tracker Markdown exports are split into individual records automatically.',
    pickFiles: 'Choose Files / ZIP',
    pickFolder: 'Choose Folder',
    selectedFilesCount: (n) => `${n} input file(s) selected`,
    clearFiles: 'Clear',
    scanningPlan: 'Inspecting files and checking safety limits…',
    buildPreviewBtn: 'Inspect & Preview',
    backBtn: 'Back',
    closeBtn: 'Close',
    startImportBtn: (n) => `Start Import (${n})`,
    cancelBtn: 'Cancel',
    doneBtn: 'Done',
    destinationLabel: 'Import Destination',
    destTracker: 'Source & Reference Tracker',
    destResearch: 'AI Research Library',
    duplicatePolicyLabel: 'Duplicate Handling (SHA-256 / URL)',
    dupSkip: 'Skip duplicates (Default)',
    dupSkipHint: 'Leave existing records untouched when hash or URL matches.',
    dupKeepBoth: 'Keep both',
    dupKeepBothHint: 'Create a new record even if a matching hash or URL exists.',
    dupUpdate: 'Update existing (Explicit opt-in)',
    dupUpdateHint: 'Merge incoming metadata into matched records without widening Buddy permissions.',
    flattenFoldersLabel: 'Flatten imported folder hierarchy',
    flattenFoldersHint: 'When off, relative folder paths are preserved in folderPath and displayed as full paths.',
    defaultFolderLabel: 'Default folder prefix (optional)',
    defaultCategoryLabel: 'Default category (optional)',
    defaultTagsLabel: 'Default tags (comma-separated)',
    previewSummaryFormats: 'Detected Formats',
    previewTotalRecords: 'Total Records',
    previewValid: 'Valid',
    previewInvalid: 'Invalid',
    previewDuplicates: 'Duplicates',
    previewFolders: 'Folder Structure',
    previewAttachments: 'Attachment Availability',
    attMatchedExisting: 'Matched existing asset',
    attMatchedInBatch: 'Matched in this batch',
    attNewBinary: 'New binary file',
    attMissing: 'Missing binary (not fabricated)',
    nativeMdBannerTitle: 'Native Multi-Record Markdown Export Detected',
    nativeMdDeclared: 'Declared records',
    nativeMdParsed: 'Parsed records',
    nativeMdExpectedDest: 'Expected destination records',
    nativeMdMismatch: 'Warning: Declared record count does not match parsed record count.',
    nativeBackupNoticeTitle: 'Native Backup Archive Detected',
    nativeBackupNoticeBody: 'Use Settings → Data Management → Backup & Restore to restore full Messy Inspiration backups.',
    securityRejectTitle: 'Archive Rejected by Security Check (Q7)',
    permissionPreserveNote: 'New Research Library records always keep all Buddy permissions disabled. Updating existing records never widens permissions.',
    progressStatusImporting: (done, total) => `Processing ${done} of ${total} records…`,
    progressStatusCancelled: 'Import cancelled safely.',
    progressStatusCompleted: 'Import complete.',
    progressStatusPartial: 'Import completed with partial failures. Review failed items below.',
    progressStatusFailed: 'Import failed. No records were saved.',
    resultSucceeded: 'Succeeded',
    resultCreated: 'Created',
    resultUpdated: 'Updated',
    resultSkipped: 'Skipped',
    resultInvalid: 'Invalid',
    resultFailed: 'Failed',
    exportErrorsCsv: 'Export Error Report (CSV)',
    exportErrorsJson: 'Export Error Report (JSON)',
    errorListTitle: 'Issues & Errors',
    folderFilterAll: 'All folders',
    folderFilterUnfiled: 'Unfiled',
  },
  migration: {
    openBtn: 'Migrate / Copy',
    title: 'Workspace Migration',
    subtitle: 'Copy records between Source & Reference Tracker and AI Research Library with verification and reversible history.',
    tabMigrate: 'Copy & Migrate',
    tabHistory: 'Migration History',
    directionLabel: 'Migration Direction',
    dirTrackerToResearch: 'Source & Reference Tracker → AI Research Library',
    dirResearchToTracker: 'AI Research Library → Source & Reference Tracker',
    scopeLabel: 'Records to Include',
    scopeSelected: (n) => `Selected records (${n})`,
    scopeFiltered: (n) => `Filtered records (${n})`,
    scopeAll: (n) => `All active records (${n})`,
    flattenFoldersLabel: 'Flatten folder hierarchy during copy',
    duplicatePolicyLabel: 'If matching destination record exists',
    dupSkip: 'Skip existing (Default)',
    dupUpdate: 'Update existing (saves Rollback Option B snapshot)',
    dupKeepBoth: 'Create a separate copy',
    antiAiBannerTitle: 'Local-Only in Anti-AI Mode',
    antiAiBannerBody: 'No AI models, API keys, or Buddy context are ever accessed. Copied Research Library records stay local with all Buddy permissions disabled and appear when you switch to AI Mode.',
    copyFirstNotice: 'Copy-first: Original records remain untouched and are never automatically deleted. You may optionally move originals to Trash later after reviewing verification.',
    fieldMatrixTitle: 'Field Mapping Matrix',
    matrixDirect: 'Direct mapping',
    matrixExtras: 'Preserved in migratedExtras',
    matrixExcluded: 'Intentionally excluded',
    previewCountLabel: (n) => `${n} source record(s) queued`,
    previewCreate: 'Will create',
    previewUpdate: 'Will update',
    previewSkip: 'Will skip',
    previewAssetsReused: 'Shared assets reused',
    confirmCheckbox: 'I understand originals remain untouched and confirm this copy-first migration.',
    executeBtn: (n) => `Run Migration (${n})`,
    executingLabel: 'Copying and verifying records…',
    verifyTitle: 'Verification Report',
    verifyOk: 'All verification checks passed.',
    verifyFailed: 'Verification reported discrepancies.',
    verifyCounts: (expected, actual) => `Records verified: ${actual} / ${expected}`,
    verifyTimestamps: 'Original dateAdded & updatedAt preserved',
    verifyAssets: 'Shared attachment hashes & ownership verified',
    verifyExcludedAi: 'AI evaluations & AI copyright fields excluded from Tracker',
    verifyBuddyOff: 'All newly created Research Library Buddy permissions are OFF',
    trashCleanupTitle: 'Optional Post-Verification Cleanup',
    trashCleanupBody: (n) => `Move the ${n} original source record(s) to Trash? Shared attachment files remain preserved whenever referenced by any record.`,
    trashCleanupConfirmBtn: 'Move Originals to Trash',
    trashCleanupDone: (n) => `Moved ${n} original record(s) to Trash.`,
    historyEmpty: 'No migration batches recorded yet.',
    historyRetentionNote: 'Migration history is retained indefinitely until you explicitly clear it (Q8).',
    historyClearBtn: 'Clear History',
    historyClearConfirm: 'Permanently clear all migration history and rollback snapshots? Migrated records themselves will NOT be deleted.',
    rollbackBtn: 'Rollback Batch',
    rollbackConfirm: 'Rollback this migration batch? Newly created unedited records will be removed, and updated records will restore their Option B snapshot if unedited.',
    rollbackProtectedNote: (n) => `${n} record(s) were protected because they were edited after migration or pre-existed.`,
    rollbackSummary: (d, r, s) => `Rollback complete: ${d} removed, ${r} restored, ${s} protected/skipped.`,
    closeBtn: 'Close',
    statusCompleted: 'Completed',
    statusPartial: 'Partial',
    statusRolledBack: 'Rolled back',
    statusPartiallyRolledBack: 'Partially rolled back',
    batchMeta: (c, u, s, f) => `Created ${c} · Updated ${u} · Skipped ${s} · Failed ${f}`,
    selectAllResearch: 'Select all Research records',
    deselectAllResearch: 'Clear Research selection',
  },
};

const ZH_TW: BulkAndMigrationCopy = {
  importWizard: {
    openBtn: '批次匯入',
    title: '批次匯入精靈',
    subtitle: '安全匯入檔案、資料夾、ZIP 壓縮檔、CSV、JSON 與原生 Markdown 匯出檔，支援預覽與逐筆錯誤隔離。',
    stepInput: '選擇來源',
    stepPreview: '預覽檢查',
    stepOptions: '匯入選項',
    stepProgress: '匯入進度',
    stepResults: '結果報告',
    dropHint: '可拖放多個檔案、資料夾或 ZIP 壓縮檔。原生來源追蹤器 Markdown 匯出檔會自動拆分為獨立紀錄。',
    pickFiles: '選擇檔案 / ZIP',
    pickFolder: '選擇資料夾',
    selectedFilesCount: (n) => `已選擇 ${n} 個來源檔案`,
    clearFiles: '清除',
    scanningPlan: '正在檢查檔案與安全性限制…',
    buildPreviewBtn: '檢查並預覽',
    backBtn: '返回',
    closeBtn: '關閉',
    startImportBtn: (n) => `開始匯入 (${n})`,
    cancelBtn: '取消',
    doneBtn: '完成',
    destinationLabel: '匯入目的地',
    destTracker: '來源與參考追蹤器',
    destResearch: 'AI 研究資料庫',
    duplicatePolicyLabel: '重複項目處理（SHA-256 / 網址）',
    dupSkip: '略過重複項目（預設）',
    dupSkipHint: '若雜湊值或網址已存在，保留既有紀錄不覆寫。',
    dupKeepBoth: '兩者保留',
    dupKeepBothHint: '即使已有相同雜湊或網址，仍建立新紀錄。',
    dupUpdate: '更新既有紀錄（需明確選擇）',
    dupUpdateHint: '合併新中繼資料，但絕不擴大既有 Buddy 讀取權限。',
    flattenFoldersLabel: '展平匯入的資料夾層級',
    flattenFoldersHint: '關閉時保留相對資料夾層級於 folderPath 並顯示完整路徑名稱。',
    defaultFolderLabel: '預設資料夾前綴（選填）',
    defaultCategoryLabel: '預設分類（選填）',
    defaultTagsLabel: '預設標籤（以逗號分隔）',
    previewSummaryFormats: '偵測到的格式',
    previewTotalRecords: '總筆數',
    previewValid: '有效',
    previewInvalid: '無效',
    previewDuplicates: '重複',
    previewFolders: '資料夾結構',
    previewAttachments: '附件可用狀態',
    attMatchedExisting: '對應既有共用資產',
    attMatchedInBatch: '對應同批次檔案',
    attNewBinary: '新二進位檔案',
    attMissing: '缺少原始檔案（不偽造）',
    nativeMdBannerTitle: '偵測到原生多筆 Markdown 匯出檔',
    nativeMdDeclared: '標頭宣告筆數',
    nativeMdParsed: '實際解析筆數',
    nativeMdExpectedDest: '預計寫入目的地筆數',
    nativeMdMismatch: '警告：宣告筆數與實際解析筆數不一致。',
    nativeBackupNoticeTitle: '偵測到原生備份壓縮檔',
    nativeBackupNoticeBody: '請前往「設定 → 資料管理 → 備份與還原」還原完整 Messy Inspiration 備份。',
    securityRejectTitle: '壓縮檔未通過安全性檢查（Q7）',
    permissionPreserveNote: '新建的研究資料紀錄預設關閉所有 Buddy 權限；更新既有紀錄時亦不會擴大權限。',
    progressStatusImporting: (done, total) => `正在處理 ${done} / ${total} 筆紀錄…`,
    progressStatusCancelled: '已安全取消匯入。',
    progressStatusCompleted: '匯入完成。',
    progressStatusPartial: '匯入已完成，但有部分項目失敗。請檢視下方錯誤清單。',
    progressStatusFailed: '匯入失敗，未儲存任何紀錄。',
    resultSucceeded: '成功',
    resultCreated: '新增',
    resultUpdated: '更新',
    resultSkipped: '略過',
    resultInvalid: '無效',
    resultFailed: '失敗',
    exportErrorsCsv: '匯出錯誤報告 (CSV)',
    exportErrorsJson: '匯出錯誤報告 (JSON)',
    errorListTitle: '異常與錯誤清單',
    folderFilterAll: '全部資料夾',
    folderFilterUnfiled: '未分類資料夾',
  },
  migration: {
    openBtn: '搬移 / 複製',
    title: '工作區資料搬移',
    subtitle: '於來源與參考追蹤器和 AI 研究資料庫之間進行複製搬移，附驗證報告與可復原紀錄。',
    tabMigrate: '複製與搬移',
    tabHistory: '搬移紀錄',
    directionLabel: '搬移方向',
    dirTrackerToResearch: '來源與參考追蹤器 → AI 研究資料庫',
    dirResearchToTracker: 'AI 研究資料庫 → 來源與參考追蹤器',
    scopeLabel: '包含紀錄範圍',
    scopeSelected: (n) => `已勾選紀錄 (${n})`,
    scopeFiltered: (n) => `目前篩選紀錄 (${n})`,
    scopeAll: (n) => `全部有效紀錄 (${n})`,
    flattenFoldersLabel: '複製時展平資料夾層級',
    duplicatePolicyLabel: '若目的地已有對應紀錄',
    dupSkip: '略過既有紀錄（預設）',
    dupUpdate: '更新既有紀錄（建立 Option B 復原快照）',
    dupKeepBoth: '建立另一份獨立副本',
    antiAiBannerTitle: '反 AI 模式純本機執行',
    antiAiBannerBody: '絕不會呼叫 AI 模型、讀取 API 金鑰或存取 Buddy 內容。複製後的研究紀錄所有 Buddy 權限皆為關閉，切換至 AI 模式後即可看到。',
    copyFirstNotice: '複製優先：原始紀錄保持原狀，絕不自動刪除。驗證完成後您可另行確認是否將原始紀錄移至垃圾桶。',
    fieldMatrixTitle: '欄位對應矩陣',
    matrixDirect: '直接對應',
    matrixExtras: '保留於 migratedExtras',
    matrixExcluded: '刻意排除',
    previewCountLabel: (n) => `共準備 ${n} 筆來源紀錄`,
    previewCreate: '將新增',
    previewUpdate: '將更新',
    previewSkip: '將略過',
    previewAssetsReused: '重複利用共用資產',
    confirmCheckbox: '我了解原始紀錄將保持不變，並確認執行此複製優先搬移。',
    executeBtn: (n) => `執行搬移 (${n})`,
    executingLabel: '正在複製並驗證紀錄…',
    verifyTitle: '驗證報告',
    verifyOk: '所有驗證項目皆已通過。',
    verifyFailed: '驗證發現差異，請檢查詳情。',
    verifyCounts: (expected, actual) => `紀錄數量驗證：${actual} / ${expected}`,
    verifyTimestamps: '保留原始 dateAdded 與 updatedAt 時間戳',
    verifyAssets: '共用附件雜湊與擁有權驗證通過',
    verifyExcludedAi: 'AI 評估與 AI 版權欄位已嚴格排除於追蹤器外',
    verifyBuddyOff: '所有新建研究紀錄的 Buddy 權限皆為關閉',
    trashCleanupTitle: '驗證後可選清理',
    trashCleanupBody: (n) => `是否將這 ${n} 筆原始來源紀錄移至垃圾桶？只要仍有任何紀錄參照，共用附件檔案都會安全保留。`,
    trashCleanupConfirmBtn: '將原始紀錄移至垃圾桶',
    trashCleanupDone: (n) => `已將 ${n} 筆原始紀錄移至垃圾桶。`,
    historyEmpty: '尚無搬移歷史紀錄。',
    historyRetentionNote: '搬移歷史紀錄將永久保留，直到您手動清除（Q8）。',
    historyClearBtn: '清除歷史紀錄',
    historyClearConfirm: '確定要永久清除所有搬移歷史與復原快照嗎？已搬移的紀錄本身不會被刪除。',
    rollbackBtn: '復原此批次',
    rollbackConfirm: '確定復原此批次嗎？未曾編輯的新建紀錄將被移除，未編輯的更新紀錄將還原為 Option B 快照。',
    rollbackProtectedNote: (n) => `有 ${n} 筆紀錄因搬移後曾被編輯或原本即存在而受到保護。`,
    rollbackSummary: (d, r, s) => `復原完成：移除 ${d} 筆、還原 ${r} 筆、保護略過 ${s} 筆。`,
    closeBtn: '關閉',
    statusCompleted: '已完成',
    statusPartial: '部分完成',
    statusRolledBack: '已復原',
    statusPartiallyRolledBack: '部分已復原',
    batchMeta: (c, u, s, f) => `新增 ${c} · 更新 ${u} · 略過 ${s} · 失敗 ${f}`,
    selectAllResearch: '全選研究紀錄',
    deselectAllResearch: '取消全選研究紀錄',
  },
};

const ZH_CN: BulkAndMigrationCopy = {
  importWizard: {
    openBtn: '批量导入',
    title: '批量导入向导',
    subtitle: '安全导入文件、文件夹、ZIP 压缩包、CSV、JSON 与原生 Markdown 导出文件，支持预览和单条错误隔离。',
    stepInput: '选择来源',
    stepPreview: '预览检查',
    stepOptions: '导入选项',
    stepProgress: '导入进度',
    stepResults: '结果报告',
    dropHint: '可拖放多个文件、文件夹或 ZIP 压缩包。原生来源追踪器 Markdown 导出文件会自动拆分为独立记录。',
    pickFiles: '选择文件 / ZIP',
    pickFolder: '选择文件夹',
    selectedFilesCount: (n) => `已选择 ${n} 个来源文件`,
    clearFiles: '清除',
    scanningPlan: '正在检查文件与安全限制…',
    buildPreviewBtn: '检查并预览',
    backBtn: '返回',
    closeBtn: '关闭',
    startImportBtn: (n) => `开始导入 (${n})`,
    cancelBtn: '取消',
    doneBtn: '完成',
    destinationLabel: '导入目标',
    destTracker: '来源与参考追踪器',
    destResearch: 'AI 研究资料库',
    duplicatePolicyLabel: '重复项处理（SHA-256 / 链接）',
    dupSkip: '跳过重复项（默认）',
    dupSkipHint: '当哈希或链接已存在时保留既有记录。',
    dupKeepBoth: '两者保留',
    dupKeepBothHint: '即使存在相同哈希或链接也创建新记录。',
    dupUpdate: '更新既有记录（需明确选择）',
    dupUpdateHint: '合并新元数据，绝不扩大既有 Buddy 读取权限。',
    flattenFoldersLabel: '扁平化导入文件夹层级',
    flattenFoldersHint: '关闭时保留相对文件夹层级于 folderPath 并显示完整路径名称。',
    defaultFolderLabel: '默认文件夹前缀（可选）',
    defaultCategoryLabel: '默认分类（可选）',
    defaultTagsLabel: '默认标签（逗号分隔）',
    previewSummaryFormats: '检测到的格式',
    previewTotalRecords: '总条数',
    previewValid: '有效',
    previewInvalid: '无效',
    previewDuplicates: '重复',
    previewFolders: '文件夹结构',
    previewAttachments: '附件可用状态',
    attMatchedExisting: '匹配现有共享资产',
    attMatchedInBatch: '匹配本批次文件',
    attNewBinary: '新二进制文件',
    attMissing: '缺少原始文件（不伪造）',
    nativeMdBannerTitle: '检测到原生多条 Markdown 导出文件',
    nativeMdDeclared: '头部声明条数',
    nativeMdParsed: '实际解析条数',
    nativeMdExpectedDest: '预计写入目标条数',
    nativeMdMismatch: '警告：声明条数与实际解析条数不一致。',
    nativeBackupNoticeTitle: '检测到原生备份压缩包',
    nativeBackupNoticeBody: '请前往“设置 → 数据管理 → 备份与恢复”恢复完整 Messy Inspiration 备份。',
    securityRejectTitle: '压缩包未通过安全检查（Q7）',
    permissionPreserveNote: '新建研究记录默认关闭所有 Buddy 权限；更新既有记录亦不会扩大权限。',
    progressStatusImporting: (done, total) => `正在处理 ${done} / ${total} 条记录…`,
    progressStatusCancelled: '已安全取消导入。',
    progressStatusCompleted: '导入完成。',
    progressStatusPartial: '导入已完成，但有部分项目失败。请查看下方错误列表。',
    progressStatusFailed: '导入失败，未保存任何记录。',
    resultSucceeded: '成功',
    resultCreated: '新增',
    resultUpdated: '更新',
    resultSkipped: '跳过',
    resultInvalid: '无效',
    resultFailed: '失败',
    exportErrorsCsv: '导出错误报告 (CSV)',
    exportErrorsJson: '导出错误报告 (JSON)',
    errorListTitle: '异常与错误列表',
    folderFilterAll: '全部文件夹',
    folderFilterUnfiled: '未分类文件夹',
  },
  migration: {
    openBtn: '迁移 / 复制',
    title: '工作区数据迁移',
    subtitle: '在来源与参考追踪器和 AI 研究资料库之间进行复制迁移，附校验报告和可回滚历史。',
    tabMigrate: '复制与迁移',
    tabHistory: '迁移历史',
    directionLabel: '迁移方向',
    dirTrackerToResearch: '来源与参考追踪器 → AI 研究资料库',
    dirResearchToTracker: 'AI 研究资料库 → 来源与参考追踪器',
    scopeLabel: '包含记录范围',
    scopeSelected: (n) => `已选记录 (${n})`,
    scopeFiltered: (n) => `当前筛选记录 (${n})`,
    scopeAll: (n) => `全部有效记录 (${n})`,
    flattenFoldersLabel: '复制时扁平化文件夹层级',
    duplicatePolicyLabel: '当目标已有匹配记录时',
    dupSkip: '跳过既有记录（默认）',
    dupUpdate: '更新既有记录（保存 Option B 回滚快照）',
    dupKeepBoth: '创建独立副本',
    antiAiBannerTitle: '反 AI 模式纯本地执行',
    antiAiBannerBody: '不会调用 AI 模型、读取 API 密钥或访问 Buddy 内容。复制后的研究记录所有 Buddy 权限均关闭，切换至 AI 模式后可见。',
    copyFirstNotice: '复制优先：原始记录保持不变，不会自动删除。校验完成后可另行确认是否移至回收站。',
    fieldMatrixTitle: '字段映射矩阵',
    matrixDirect: '直接映射',
    matrixExtras: '保留在 migratedExtras',
    matrixExcluded: '刻意排除',
    previewCountLabel: (n) => `已准备 ${n} 条源记录`,
    previewCreate: '将新增',
    previewUpdate: '将更新',
    previewSkip: '将跳过',
    previewAssetsReused: '复用共享资产',
    confirmCheckbox: '我了解原始记录将保持不变，并确认执行复制优先迁移。',
    executeBtn: (n) => `执行迁移 (${n})`,
    executingLabel: '正在复制并校验记录…',
    verifyTitle: '校验报告',
    verifyOk: '所有校验项目均已通过。',
    verifyFailed: '校验发现差异，请查看详情。',
    verifyCounts: (expected, actual) => `记录数量校验：${actual} / ${expected}`,
    verifyTimestamps: '保留原始 dateAdded 与 updatedAt 时间戳',
    verifyAssets: '共享附件哈希与所有权校验通过',
    verifyExcludedAi: 'AI 评估与 AI 版权字段已严格排除出追踪器',
    verifyBuddyOff: '所有新建研究记录的 Buddy 权限均已关闭',
    trashCleanupTitle: '校验后可选清理',
    trashCleanupBody: (n) => `是否将这 ${n} 条原始记录移至回收站？只要仍有任何记录引用，共享附件均会保留。`,
    trashCleanupConfirmBtn: '将原始记录移至回收站',
    trashCleanupDone: (n) => `已将 ${n} 条原始记录移至回收站。`,
    historyEmpty: '暂无迁移历史记录。',
    historyRetentionNote: '迁移历史记录将长期保留，直到您手动清除（Q8）。',
    historyClearBtn: '清除历史记录',
    historyClearConfirm: '确定永久清除所有迁移历史和回滚快照吗？已迁移的记录本身不会被删除。',
    rollbackBtn: '回滚此批次',
    rollbackConfirm: '确定回滚此批次吗？未编辑的新建记录将被移除，未编辑的更新记录将恢复 Option B 快照。',
    rollbackProtectedNote: (n) => `有 ${n} 条记录因迁移后被编辑或原本已存在而被保护。`,
    rollbackSummary: (d, r, s) => `回滚完成：移除 ${d} 条、恢复 ${r} 条、保护跳过 ${s} 条。`,
    closeBtn: '关闭',
    statusCompleted: '已完成',
    statusPartial: '部分完成',
    statusRolledBack: '已回滚',
    statusPartiallyRolledBack: '部分已回滚',
    batchMeta: (c, u, s, f) => `新增 ${c} · 更新 ${u} · 跳过 ${s} · 失败 ${f}`,
    selectAllResearch: '全选研究记录',
    deselectAllResearch: '清除研究记录选择',
  },
};

const JA: BulkAndMigrationCopy = {
  importWizard: {
    openBtn: '一括インポート',
    title: '一括インポートウィザード',
    subtitle: 'ファイル、フォルダ、ZIP、CSV、JSON、ネイティブ Markdown エクスポートをプレビュー付きで安全に取り込みます。',
    stepInput: '入力',
    stepPreview: 'プレビュー',
    stepOptions: 'オプション',
    stepProgress: '進行状況',
    stepResults: '結果',
    dropHint: 'ファイル、フォルダ、ZIP をドロップしてください。ネイティブのトラッカー Markdown エクスポートは個別レコードに自動分割されます。',
    pickFiles: 'ファイル / ZIP を選択',
    pickFolder: 'フォルダを選択',
    selectedFilesCount: (n) => `${n} 件の入力ファイルを選択中`,
    clearFiles: 'クリア',
    scanningPlan: 'ファイルと安全制限を検査しています…',
    buildPreviewBtn: '検査してプレビュー',
    backBtn: '戻る',
    closeBtn: '閉じる',
    startImportBtn: (n) => `インポート開始 (${n})`,
    cancelBtn: 'キャンセル',
    doneBtn: '完了',
    destinationLabel: 'インポート先',
    destTracker: 'ソース・リファレンストラッカー',
    destResearch: 'AI リサーチライブラリ',
    duplicatePolicyLabel: '重複処理 (SHA-256 / URL)',
    dupSkip: '重複をスキップ（既定）',
    dupSkipHint: 'ハッシュまたは URL が一致する既存レコードを保持します。',
    dupKeepBoth: '両方保持',
    dupKeepBothHint: '一致しても新しいレコードを作成します。',
    dupUpdate: '既存を更新（明示的オプトイン）',
    dupUpdateHint: 'Buddy 権限を拡張せずメタデータを統合します。',
    flattenFoldersLabel: 'フォルダ階層をフラット化する',
    flattenFoldersHint: 'オフの場合、相対パスを folderPath に保持しフルパス名で表示します。',
    defaultFolderLabel: '既定フォルダ接頭辞（任意）',
    defaultCategoryLabel: '既定カテゴリ（任意）',
    defaultTagsLabel: '既定タグ（カンマ区切り）',
    previewSummaryFormats: '検出形式',
    previewTotalRecords: '総レコード数',
    previewValid: '有効',
    previewInvalid: '無効',
    previewDuplicates: '重複',
    previewFolders: 'フォルダ構成',
    previewAttachments: '添付ファイル状態',
    attMatchedExisting: '既存共有アセットと一致',
    attMatchedInBatch: '同一バッチ内で一致',
    attNewBinary: '新規バイナリ',
    attMissing: 'バイナリ不足（偽造なし）',
    nativeMdBannerTitle: 'ネイティブ複数レコード Markdown エクスポート検出',
    nativeMdDeclared: 'ヘッダー宣言件数',
    nativeMdParsed: '解析件数',
    nativeMdExpectedDest: '登録予定件数',
    nativeMdMismatch: '警告: 宣言件数と解析件数が一致しません。',
    nativeBackupNoticeTitle: 'ネイティブバックアップ ZIP を検出',
    nativeBackupNoticeBody: '完全バックアップの復元には「設定 → データ管理 → バックアップと復元」を使用してください。',
    securityRejectTitle: 'セキュリティチェックにより拒否されました (Q7)',
    permissionPreserveNote: '新規リサーチレコードは Buddy 権限がすべてオフで作成され、更新時も権限を拡張しません。',
    progressStatusImporting: (done, total) => `${done} / ${total} 件を処理中…`,
    progressStatusCancelled: 'インポートを安全にキャンセルしました。',
    progressStatusCompleted: 'インポート完了。',
    progressStatusPartial: '一部の項目が失敗しました。下のエラー一覧を確認してください。',
    progressStatusFailed: 'インポートに失敗しました。レコードは保存されませんでした。',
    resultSucceeded: '成功',
    resultCreated: '作成',
    resultUpdated: '更新',
    resultSkipped: 'スキップ',
    resultInvalid: '無効',
    resultFailed: '失敗',
    exportErrorsCsv: 'エラーレポート出力 (CSV)',
    exportErrorsJson: 'エラーレポート出力 (JSON)',
    errorListTitle: 'エラー・警告一覧',
    folderFilterAll: 'すべてのフォルダ',
    folderFilterUnfiled: '未分類フォルダ',
  },
  migration: {
    openBtn: '移行 / コピー',
    title: 'ワークスペース移行',
    subtitle: 'トラッカーと AI リサーチライブラリ間で検証付き・復元可能なコピー移行を行います。',
    tabMigrate: 'コピー移行',
    tabHistory: '移行履歴',
    directionLabel: '移行方向',
    dirTrackerToResearch: 'トラッカー → AI リサーチライブラリ',
    dirResearchToTracker: 'AI リサーチライブラリ → トラッカー',
    scopeLabel: '対象範囲',
    scopeSelected: (n) => `選択済み (${n})`,
    scopeFiltered: (n) => `絞り込み済み (${n})`,
    scopeAll: (n) => `有効な全件 (${n})`,
    flattenFoldersLabel: 'コピー時にフォルダ階層をフラット化する',
    duplicatePolicyLabel: '一致する移行先レコードがある場合',
    dupSkip: '既存をスキップ（既定）',
    dupUpdate: '既存を更新（Option B スナップショット保存）',
    dupKeepBoth: '別のコピーを作成',
    antiAiBannerTitle: 'アンチ AI モードは完全ローカル実行',
    antiAiBannerBody: 'AI モデル、API キー、Buddy コンテキストには一切アクセスしません。コピー先のリサーチレコードは全 Buddy 権限オフで保存されます。',
    copyFirstNotice: 'コピー優先: 元レコードは自動削除されません。検証後に必要ならゴミ箱へ移動できます。',
    fieldMatrixTitle: 'フィールドマッピング',
    matrixDirect: '直接マッピング',
    matrixExtras: 'migratedExtras に保持',
    matrixExcluded: '意図的に除外',
    previewCountLabel: (n) => `${n} 件の元レコードを準備中`,
    previewCreate: '作成予定',
    previewUpdate: '更新予定',
    previewSkip: 'スキップ予定',
    previewAssetsReused: '共有アセット再利用',
    confirmCheckbox: '元レコードが変更されないことを理解し、コピー優先移行を実行します。',
    executeBtn: (n) => `移行を実行 (${n})`,
    executingLabel: 'コピーと検証を実行中…',
    verifyTitle: '検証レポート',
    verifyOk: 'すべての検証チェックに合格しました。',
    verifyFailed: '検証で不一致が見つかりました。',
    verifyCounts: (expected, actual) => `件数検証: ${actual} / ${expected}`,
    verifyTimestamps: '元の dateAdded / updatedAt を保持',
    verifyAssets: '共有添付ハッシュ・所有権を検証',
    verifyExcludedAi: 'AI 評価・AI 著作権フィールドはトラッカーから除外',
    verifyBuddyOff: '新規リサーチレコードの Buddy 権限はすべてオフ',
    trashCleanupTitle: '検証後の任意クリーンアップ',
    trashCleanupBody: (n) => `元のソースレコード ${n} 件をゴミ箱へ移動しますか？参照が残る共有ファイルは保持されます。`,
    trashCleanupConfirmBtn: '元レコードをゴミ箱へ移動',
    trashCleanupDone: (n) => `${n} 件をゴミ箱へ移動しました。`,
    historyEmpty: '移行履歴はまだありません。',
    historyRetentionNote: '履歴は手動で消去するまで保持されます (Q8)。',
    historyClearBtn: '履歴を消去',
    historyClearConfirm: '移行履歴と復元スナップショットを完全消去しますか？移行済みレコードは削除されません。',
    rollbackBtn: 'バッチをロールバック',
    rollbackConfirm: 'このバッチをロールバックしますか？未編集の新規作成レコードは削除され、更新レコードは Option B スナップショットから復元されます。',
    rollbackProtectedNote: (n) => `${n} 件は移行後の編集または既存データのため保護されました。`,
    rollbackSummary: (d, r, s) => `完了: 削除 ${d} 件 / 復元 ${r} 件 / 保護・スキップ ${s} 件。`,
    closeBtn: '閉じる',
    statusCompleted: '完了',
    statusPartial: '一部完了',
    statusRolledBack: 'ロールバック済み',
    statusPartiallyRolledBack: '一部ロールバック済み',
    batchMeta: (c, u, s, f) => `作成 ${c} · 更新 ${u} · スキップ ${s} · 失敗 ${f}`,
    selectAllResearch: 'リサーチ記録を全選択',
    deselectAllResearch: 'リサーチ選択を解除',
  },
};

const KO: BulkAndMigrationCopy = {
  importWizard: {
    openBtn: '대량 가져오기',
    title: '대량 가져오기 마법사',
    subtitle: '파일, 폴더, ZIP, CSV, JSON 및 기본 Markdown 내보내기를 미리보기와 오류 격리로 안전하게 가져옵니다.',
    stepInput: '입력',
    stepPreview: '미리보기',
    stepOptions: '옵션',
    stepProgress: '진행률',
    stepResults: '결과',
    dropHint: '파일, 폴더 또는 ZIP 아카이브를 여기에 놓으세요. 기본 트래커 Markdown 내보내기는 개별 레코드로 자동 분리됩니다.',
    pickFiles: '파일 / ZIP 선택',
    pickFolder: '폴더 선택',
    selectedFilesCount: (n) => `${n}개의 입력 파일 선택됨`,
    clearFiles: '지우기',
    scanningPlan: '파일 및 보안 제한을 검사하는 중…',
    buildPreviewBtn: '검사 및 미리보기',
    backBtn: '뒤로',
    closeBtn: '닫기',
    startImportBtn: (n) => `가져오기 시작 (${n})`,
    cancelBtn: '취소',
    doneBtn: '완료',
    destinationLabel: '가져오기 대상',
    destTracker: '출처 및 참고 트래커',
    destResearch: 'AI 리서치 라이브러리',
    duplicatePolicyLabel: '중복 처리 (SHA-256 / URL)',
    dupSkip: '중복 건너뛰기 (기본값)',
    dupSkipHint: '해시 또는 URL이 일치하는 기존 레코드를 유지합니다.',
    dupKeepBoth: '둘 다 유지',
    dupKeepBothHint: '일치해도 새 레코드를 생성합니다.',
    dupUpdate: '기존 업데이트 (명시적 선택)',
    dupUpdateHint: 'Buddy 권한을 넓히지 않고 메타데이터를 병합합니다.',
    flattenFoldersLabel: '가져온 폴더 계층 평탄화',
    flattenFoldersHint: '끄면 상대 경로를 folderPath에 보존하고 전체 경로로 표시합니다.',
    defaultFolderLabel: '기본 폴더 접두사 (선택)',
    defaultCategoryLabel: '기본 카테고리 (선택)',
    defaultTagsLabel: '기본 태그 (쉼표 구분)',
    previewSummaryFormats: '감지된 형식',
    previewTotalRecords: '전체 레코드',
    previewValid: '유효',
    previewInvalid: '오류',
    previewDuplicates: '중복',
    previewFolders: '폴더 구조',
    previewAttachments: '첨부 파일 상태',
    attMatchedExisting: '기존 공유 자산과 일치',
    attMatchedInBatch: '현재 배치에서 일치',
    attNewBinary: '새 바이너리 파일',
    attMissing: '원본 파일 없음 (위조 안 함)',
    nativeMdBannerTitle: '기본 다중 레코드 Markdown 내보내기 감지',
    nativeMdDeclared: '헤더 선언 수',
    nativeMdParsed: '실제 파싱 수',
    nativeMdExpectedDest: '저장 예정 수',
    nativeMdMismatch: '경고: 선언 수와 실제 파싱 수가 일치하지 않습니다.',
    nativeBackupNoticeTitle: '기본 백업 아카이브 감지',
    nativeBackupNoticeBody: '전체 백업 복원은 설정 → 데이터 관리 → 백업 및 복원에서 진행하세요.',
    securityRejectTitle: '보안 검사로 거부된 아카이브 (Q7)',
    permissionPreserveNote: '새 리서치 레코드는 모든 Buddy 권한이 꺼진 상태로 생성되며 업데이트 시에도 권한이 확장되지 않습니다.',
    progressStatusImporting: (done, total) => `${done} / ${total} 레코드 처리 중…`,
    progressStatusCancelled: '가져오기가 안전하게 취소되었습니다.',
    progressStatusCompleted: '가져오기 완료.',
    progressStatusPartial: '일부 항목이 실패했습니다. 아래 오류 목록을 확인하세요.',
    progressStatusFailed: '가져오기에 실패했습니다. 저장된 레코드가 없습니다.',
    resultSucceeded: '성공',
    resultCreated: '생성',
    resultUpdated: '업데이트',
    resultSkipped: '건너뜀',
    resultInvalid: '오류',
    resultFailed: '실패',
    exportErrorsCsv: '오류 보고서 내보내기 (CSV)',
    exportErrorsJson: '오류 보고서 내보내기 (JSON)',
    errorListTitle: '오류 및 경고 목록',
    folderFilterAll: '모든 폴더',
    folderFilterUnfiled: '미분류 폴더',
  },
  migration: {
    openBtn: '이동 / 복사',
    title: '워크스페이스 마이그레이션',
    subtitle: '트래커와 AI 리서치 라이브러리 간 검증 및 되돌리기가 가능한 복사 마이그레이션을 수행합니다.',
    tabMigrate: '복사 및 이동',
    tabHistory: '마이그레이션 기록',
    directionLabel: '방향',
    dirTrackerToResearch: '트래커 → AI 리서치 라이브러리',
    dirResearchToTracker: 'AI 리서치 라이브러리 → 트래커',
    scopeLabel: '대상 범위',
    scopeSelected: (n) => `선택된 레코드 (${n})`,
    scopeFiltered: (n) => `필터된 레코드 (${n})`,
    scopeAll: (n) => `모든 활성 레코드 (${n})`,
    flattenFoldersLabel: '복사 시 폴더 계층 평탄화',
    duplicatePolicyLabel: '일치하는 대상 레코드가 있는 경우',
    dupSkip: '기존 건너뛰기 (기본값)',
    dupUpdate: '기존 업데이트 (Option B 스냅샷 저장)',
    dupKeepBoth: '별도 사본 생성',
    antiAiBannerTitle: 'Anti-AI 모드 완전 로컬 실행',
    antiAiBannerBody: 'AI 모델, API 키, Buddy 컨텍스트에 절대 접근하지 않습니다. 복사된 리서치 레코드는 모든 Buddy 권한이 꺼진 상태로 저장됩니다.',
    copyFirstNotice: '복사 우선: 원본 레코드는 자동 삭제되지 않습니다. 검증 후 필요시 별도 확인으로 휴지통에 이동할 수 있습니다.',
    fieldMatrixTitle: '필드 매핑 매트릭스',
    matrixDirect: '직접 매핑',
    matrixExtras: 'migratedExtras에 보존',
    matrixExcluded: '의도적으로 제외',
    previewCountLabel: (n) => `${n}개의 원본 레코드 준비됨`,
    previewCreate: '생성 예정',
    previewUpdate: '업데이트 예정',
    previewSkip: '건너뜀 예정',
    previewAssetsReused: '공유 자산 재사용',
    confirmCheckbox: '원본이 유지됨을 이해했으며 복사 우선 마이그레이션을 확인합니다.',
    executeBtn: (n) => `마이그레이션 실행 (${n})`,
    executingLabel: '복사 및 검증 중…',
    verifyTitle: '검증 보고서',
    verifyOk: '모든 검증 검사를 통과했습니다.',
    verifyFailed: '검증에서 불일치가 발견되었습니다.',
    verifyCounts: (expected, actual) => `레코드 검증: ${actual} / ${expected}`,
    verifyTimestamps: '원본 dateAdded 및 updatedAt 보존',
    verifyAssets: '공유 첨부 해시 및 소유권 검증 완료',
    verifyExcludedAi: 'AI 평가 및 AI 저작권 필드는 트래커에서 제외됨',
    verifyBuddyOff: '모든 새 리서치 레코드의 Buddy 권한 꺼짐',
    trashCleanupTitle: '검증 후 선택적 정리',
    trashCleanupBody: (n) => `원본 레코드 ${n}개를 휴지통으로 이동하시겠습니까? 참조가 남은 공유 파일은 유지됩니다.`,
    trashCleanupConfirmBtn: '원본을 휴지통으로 이동',
    trashCleanupDone: (n) => `${n}개 원본을 휴지통으로 이동했습니다.`,
    historyEmpty: '마이그레이션 기록이 없습니다.',
    historyRetentionNote: '기록은 사용자가 직접 삭제할 때까지 유지됩니다 (Q8).',
    historyClearBtn: '기록 지우기',
    historyClearConfirm: '모든 마이그레이션 기록과 롤백 스냅샷을 삭제하시겠습니까? 마이그레이션된 레코드는 삭제되지 않습니다.',
    rollbackBtn: '배치 되돌리기',
    rollbackConfirm: '이 배치를 되돌리시겠습니까? 편집되지 않은 새 레코드는 삭제되고 업데이트된 레코드는 Option B 스냅샷으로 복원됩니다.',
    rollbackProtectedNote: (n) => `${n}개 레코드는 이후 편집되었거나 기존 데이터여서 보호되었습니다.`,
    rollbackSummary: (d, r, s) => `완료: 삭제 ${d}개, 복원 ${r}개, 보호/건너뜀 ${s}개.`,
    closeBtn: '닫기',
    statusCompleted: '완료',
    statusPartial: '부분 완료',
    statusRolledBack: '되돌림',
    statusPartiallyRolledBack: '부분 되돌림',
    batchMeta: (c, u, s, f) => `생성 ${c} · 업데이트 ${u} · 건너뜀 ${s} · 실패 ${f}`,
    selectAllResearch: '리서치 레코드 전체 선택',
    deselectAllResearch: '리서치 선택 해제',
  },
};

const COPY_MAP: Record<AppLanguage, BulkAndMigrationCopy> = {
  en: EN,
  'zh-TW': ZH_TW,
  'zh-CN': ZH_CN,
  ja: JA,
  ko: KO,
};

export function getBulkAndMigrationCopy(language: AppLanguage): BulkAndMigrationCopy {
  return COPY_MAP[language] ?? ZH_TW;
}
