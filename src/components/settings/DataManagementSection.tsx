import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Database,
  Download,
  RotateCcw,
  Upload,
} from 'lucide-react';
import {
  ArchiveRecord,
  CanvasItem,
  ChatThread,
  ExportCategory,
  ExportFormat,
  ExportScope,
  ImportConflictStrategy,
} from '../../types/models';
import {
  applyBackupImportPackage,
  exportWorkspaceData,
  ImportSummaryReport,
  parseBackupImportFile,
  ParsedBackupPackage,
} from '../../services/dataPortability';

interface DataManagementSectionProps {
  canvasItems: CanvasItem[];
  chatThreads: ChatThread[];
  archiveRecords: ArchiveRecord[];
  onDataChanged: () => Promise<void>;
  onResetDemoData: () => Promise<void>;
}

export const DataManagementSection: React.FC<DataManagementSectionProps> = ({
  canvasItems,
  chatThreads,
  archiveRecords,
  onDataChanged,
  onResetDemoData,
}) => {
  // Export state
  const [exportScope, setExportScope] = useState<ExportScope>('full');
  const [exportFormat, setExportFormat] = useState<ExportFormat>('zip');
  const [exportCategories, setExportCategories] = useState<ExportCategory[]>([
    'canvas',
    'chat',
    'archive',
    'preview',
    'settings',
  ]);
  const [selExportCanvas, setSelExportCanvas] = useState<string[]>([]);
  const [selExportChat, setSelExportChat] = useState<string[]>([]);
  const [selExportArchive, setSelExportArchive] = useState<string[]>([]);
  const [exportBusy, setExportBusy] = useState(false);

  // Import state
  const importInputRef = useRef<HTMLInputElement>(null);
  const [parsedImport, setParsedImport] = useState<ParsedBackupPackage | null>(
    null
  );
  const [importError, setImportError] = useState<string | null>(null);
  const [selImportCanvas, setSelImportCanvas] = useState<string[]>([]);
  const [selImportChat, setSelImportChat] = useState<string[]>([]);
  const [selImportArchive, setSelImportArchive] = useState<string[]>([]);
  const [importIncludePreview, setImportIncludePreview] = useState(true);
  const [importIncludeSettings, setImportIncludeSettings] = useState(true);
  const [conflictStrategy, setConflictStrategy] =
    useState<ImportConflictStrategy>('merge');
  const [confirmReplaceAck, setConfirmReplaceAck] = useState(false);
  const [importReport, setImportReport] = useState<ImportSummaryReport | null>(
    null
  );
  const [importBusy, setImportBusy] = useState(false);

  // Reset state
  const [confirmReset, setConfirmReset] = useState(false);

  const toggleCategory = (cat: ExportCategory) => {
    setExportCategories((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
    );
  };

  const toggleIdInList = (
    id: string,
    list: string[],
    setter: React.Dispatch<React.SetStateAction<string[]>>,
    singleOnly: boolean
  ) => {
    if (singleOnly) {
      setter([id]);
    } else {
      setter(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
    }
  };

  const handleRunExport = async () => {
    setExportBusy(true);
    try {
      const activeCats: ExportCategory[] =
        exportScope === 'full'
          ? ['canvas', 'chat', 'archive', 'preview', 'settings']
          : exportScope === 'single' || exportScope === 'selected'
            ? (['canvas', 'chat', 'archive'] as ExportCategory[])
            : exportCategories;

      const { blob, filename } = await exportWorkspaceData({
        scope: exportScope,
        categories: activeCats,
        format: exportFormat,
        selectedCanvasIds: selExportCanvas,
        selectedThreadIds: selExportChat,
        selectedArchiveIds: selExportArchive,
      });

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } finally {
      setExportBusy(false);
    }
  };

  const handleFileChosenForImport = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setImportError(null);
    setImportReport(null);
    setConfirmReplaceAck(false);

    try {
      const pkg = await parseBackupImportFile(files[0]);
      setParsedImport(pkg);
      setSelImportCanvas(pkg.canvasItems.map((i) => i.id));
      setSelImportChat(pkg.chatThreads.map((t) => t.id));
      setSelImportArchive(pkg.archiveRecords.map((a) => a.id));
      setImportIncludePreview(Boolean(pkg.creativePreview));
      setImportIncludeSettings(
        Boolean(pkg.aiConnections?.length || pkg.aiFeatureRouting?.length)
      );
    } catch (err) {
      setParsedImport(null);
      setImportError(
        err instanceof Error
          ? err.message
          : '檔案解析失敗，現有資料庫內容完全未受影響。'
      );
    }
  };

  const handleExecuteImport = async () => {
    if (!parsedImport) return;
    if (conflictStrategy === 'replace' && !confirmReplaceAck) return;

    setImportBusy(true);
    setImportError(null);
    try {
      const summary = await applyBackupImportPackage(parsedImport, {
        selectedCanvasIds: selImportCanvas,
        selectedThreadIds: selImportChat,
        selectedArchiveIds: selImportArchive,
        includePreview: importIncludePreview,
        includeSettings: importIncludeSettings,
        conflictStrategy,
      });
      await onDataChanged();
      setImportReport(summary);
      setParsedImport(null);
    } catch (err) {
      setImportError(
        err instanceof Error
          ? `匯入過程中發生錯誤（${err.message}），請檢查資料完整性。`
          : '匯入失敗。'
      );
    } finally {
      setImportBusy(false);
    }
  };

  const totalExportSelectedCount =
    selExportCanvas.length + selExportChat.length + selExportArchive.length;

  return (
    <div className="space-y-6">
      <input
        ref={importInputRef}
        type="file"
        accept=".json,.txt,.zip,application/json,text/plain,application/zip"
        className="hidden"
        onChange={(e) => {
          void handleFileChosenForImport(e.target.files);
          e.target.value = '';
        }}
      />

      {/* Local Storage Summary */}
      <section className="rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Database className="w-4 h-4 text-[#2F5E4E] dark:text-[#6BAF96]" />
          <h3 className="text-base font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
            本機資料庫現況（messy-inspiration-db）
          </h3>
        </div>
        <p className="text-xs text-[#5D5B55] dark:text-[#A8A49B] leading-relaxed">
          所有創作素材、圖片與文件二進位檔、夥伴對話、外部匯入紀錄及權限設定皆儲存於瀏覽器 IndexedDB，不會上傳至第三方伺服器。
        </p>

        <div className="grid grid-cols-3 gap-3">
          <div className="rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/8 dark:border-white/10 p-3">
            <div className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93]">
              Messy Space 素材
            </div>
            <div className="text-lg font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] font-tabular mt-0.5">
              {canvasItems.length}
            </div>
          </div>
          <div className="rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/8 dark:border-white/10 p-3">
            <div className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93]">
              夥伴聊天對話串
            </div>
            <div className="text-lg font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] font-tabular mt-0.5">
              {chatThreads.length}
            </div>
          </div>
          <div className="rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/8 dark:border-white/10 p-3">
            <div className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93]">
              外部 AI 對話紀錄庫
            </div>
            <div className="text-lg font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] font-tabular mt-0.5">
              {archiveRecords.length}
            </div>
          </div>
        </div>
      </section>

      {/* Import Data & Restore */}
      <section className="rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
              匯入資料與備份還原（Import Data）
            </h3>
            <p className="text-xs text-[#6E6C66] dark:text-[#9D9A93] mt-0.5">
              支援 JSON、TXT 與包含圖片/文件二進位檔的 ZIP 完整備份。匯入前會先驗證格式，不會靜默覆蓋現有資料。
            </p>
          </div>
          <button
            type="button"
            onClick={() => importInputRef.current?.click()}
            className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-[#2F5E4E] hover:bg-[#264D40] text-white cursor-pointer shrink-0"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>匯入資料 (.json / .txt / .zip)</span>
          </button>
        </div>

        {importError && (
          <div className="rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 p-3 text-xs text-red-900 dark:text-red-200 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{importError}</span>
          </div>
        )}

        {importReport && (
          <div className="rounded-lg bg-[#EBF2EF] dark:bg-[#22352E] border border-[#2F5E4E]/25 p-3 text-xs text-[#2F5E4E] dark:text-[#88C7B0] flex items-center gap-2 font-tabular">
            <Check className="w-4 h-4 shrink-0" />
            <span>
              匯入完成：新增 {importReport.added} 筆 · 更新/合併 {importReport.updated} 筆 · 跳過重複 {importReport.skipped} 筆
            </span>
          </div>
        )}

        {parsedImport && (
          <div className="rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/12 p-4 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                已驗證匯入檔案（{parsedImport.format.toUpperCase()}）— 請選擇要匯入的項目與衝突處理方式
              </div>
              <button
                type="button"
                onClick={() => setParsedImport(null)}
                className="text-xs text-[#6E6C66] hover:text-[#1E1F1C] dark:hover:text-white cursor-pointer"
              >
                取消匯入
              </button>
            </div>

            {/* Selectable Imported Items */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <div className="rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/8 dark:border-white/10 p-3 space-y-1.5 max-h-40 overflow-y-auto">
                <div className="font-medium text-[#1E1F1C] dark:text-[#ECEAE4]">
                  Messy Space（{selImportCanvas.length}/{parsedImport.canvasItems.length}）
                </div>
                {parsedImport.canvasItems.map((it) => (
                  <label key={it.id} className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selImportCanvas.includes(it.id)}
                      onChange={() =>
                        toggleIdInList(
                          it.id,
                          selImportCanvas,
                          setSelImportCanvas,
                          false
                        )
                      }
                      className="accent-[#2F5E4E]"
                    />
                    <span className="truncate text-[#4F4D47] dark:text-[#C2BEB5]">
                      {it.title || it.fileName || it.id}
                    </span>
                  </label>
                ))}
              </div>

              <div className="rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/8 dark:border-white/10 p-3 space-y-1.5 max-h-40 overflow-y-auto">
                <div className="font-medium text-[#1E1F1C] dark:text-[#ECEAE4]">
                  夥伴對話（{selImportChat.length}/{parsedImport.chatThreads.length}）
                </div>
                {parsedImport.chatThreads.map((t) => (
                  <label key={t.id} className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selImportChat.includes(t.id)}
                      onChange={() =>
                        toggleIdInList(t.id, selImportChat, setSelImportChat, false)
                      }
                      className="accent-[#2F5E4E]"
                    />
                    <span className="truncate text-[#4F4D47] dark:text-[#C2BEB5]">
                      {t.title}
                    </span>
                  </label>
                ))}
              </div>

              <div className="rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/8 dark:border-white/10 p-3 space-y-1.5 max-h-40 overflow-y-auto">
                <div className="font-medium text-[#1E1F1C] dark:text-[#ECEAE4]">
                  外部紀錄庫（{selImportArchive.length}/{parsedImport.archiveRecords.length}）
                </div>
                {parsedImport.archiveRecords.map((a) => (
                  <label key={a.id} className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selImportArchive.includes(a.id)}
                      onChange={() =>
                        toggleIdInList(
                          a.id,
                          selImportArchive,
                          setSelImportArchive,
                          false
                        )
                      }
                      className="accent-[#2F5E4E]"
                    />
                    <span className="truncate text-[#4F4D47] dark:text-[#C2BEB5]">
                      {a.title}
                    </span>
                  </label>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap gap-4 text-xs">
              {parsedImport.creativePreview && (
                <label className="flex items-center gap-1.5 cursor-pointer text-[#1E1F1C] dark:text-[#ECEAE4]">
                  <input
                    type="checkbox"
                    checked={importIncludePreview}
                    onChange={(e) => setImportIncludePreview(e.target.checked)}
                    className="accent-[#2F5E4E]"
                  />
                  <span>包含 Creative Preview</span>
                </label>
              )}
              {(parsedImport.aiConnections?.length ||
                parsedImport.aiFeatureRouting?.length) && (
                <label className="flex items-center gap-1.5 cursor-pointer text-[#1E1F1C] dark:text-[#ECEAE4]">
                  <input
                    type="checkbox"
                    checked={importIncludeSettings}
                    onChange={(e) => setImportIncludeSettings(e.target.checked)}
                    className="accent-[#2F5E4E]"
                  />
                  <span>包含設定與 AI 連接結構</span>
                </label>
              )}
            </div>

            {/* Conflict Resolution */}
            <div className="pt-3 border-t border-[#1E1F1C]/10 dark:border-white/10 space-y-2">
              <div className="text-xs font-medium text-[#1E1F1C] dark:text-[#ECEAE4]">
                遇到相同 ID 紀錄時的衝突處理方式：
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                <label className="flex items-start gap-2 p-2.5 rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/12 cursor-pointer">
                  <input
                    type="radio"
                    name="conflict_strategy"
                    checked={conflictStrategy === 'merge'}
                    onChange={() => {
                      setConflictStrategy('merge');
                      setConfirmReplaceAck(false);
                    }}
                    className="mt-0.5 accent-[#2F5E4E]"
                  />
                  <div>
                    <div className="font-medium text-[#1E1F1C] dark:text-[#ECEAE4]">
                      合併（Merge）
                    </div>
                    <div className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93]">
                      新增項目並安全合併對話訊息與既有筆記
                    </div>
                  </div>
                </label>

                <label className="flex items-start gap-2 p-2.5 rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/12 cursor-pointer">
                  <input
                    type="radio"
                    name="conflict_strategy"
                    checked={conflictStrategy === 'skip'}
                    onChange={() => {
                      setConflictStrategy('skip');
                      setConfirmReplaceAck(false);
                    }}
                    className="mt-0.5 accent-[#2F5E4E]"
                  />
                  <div>
                    <div className="font-medium text-[#1E1F1C] dark:text-[#ECEAE4]">
                      跳過重複（Skip）
                    </div>
                    <div className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93]">
                      僅匯入不存在的新項目，完全不動現有資料
                    </div>
                  </div>
                </label>

                <label className="flex items-start gap-2 p-2.5 rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/12 cursor-pointer">
                  <input
                    type="radio"
                    name="conflict_strategy"
                    checked={conflictStrategy === 'replace'}
                    onChange={() => setConflictStrategy('replace')}
                    className="mt-0.5 accent-[#2F5E4E]"
                  />
                  <div>
                    <div className="font-medium text-red-700 dark:text-red-400">
                      取代現有（Replace）
                    </div>
                    <div className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93]">
                      以匯入內容覆蓋同 ID 的現有紀錄
                    </div>
                  </div>
                </label>
              </div>

              {conflictStrategy === 'replace' && (
                <label className="flex items-center gap-2 p-2.5 rounded-md bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-900 dark:text-red-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={confirmReplaceAck}
                    onChange={(e) => setConfirmReplaceAck(e.target.checked)}
                    className="accent-red-700"
                  />
                  <span>
                    我已確認：相同 ID 的現有紀錄將被匯入檔案取代。
                  </span>
                </label>
              )}
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                disabled={
                  importBusy ||
                  (conflictStrategy === 'replace' && !confirmReplaceAck)
                }
                onClick={() => void handleExecuteImport()}
                className="px-4 py-2 text-xs font-medium rounded-md bg-[#2F5E4E] hover:bg-[#264D40] text-white disabled:opacity-40 cursor-pointer"
              >
                {importBusy ? '正在匯入⋯' : '執行匯入至本機資料庫'}
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Export Data & Full Backup */}
      <section className="rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-6 space-y-4">
        <div>
          <h3 className="text-base font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
            匯出資料與完整備份（Export Data）
          </h3>
          <p className="text-xs text-[#6E6C66] dark:text-[#9D9A93] mt-0.5">
            ZIP 與 JSON 格式皆會完整保存圖片、上傳文件二進位檔、唯一 ID、時間戳記、個人筆記、收藏、封存與授權狀態。
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div>
            <label className="block text-[11px] text-[#6E6C66] dark:text-[#9D9A93] mb-1">
              匯出範圍
            </label>
            <select
              value={exportScope}
              onChange={(e) => {
                setExportScope(e.target.value as ExportScope);
                setSelExportCanvas([]);
                setSelExportChat([]);
                setSelExportArchive([]);
              }}
              aria-label="匯出範圍"
              className="w-full px-3 py-2 rounded-md bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4]"
            >
              <option value="full">完整資料庫備份（全部內容）</option>
              <option value="category">指定分類／集合</option>
              <option value="selected">複選指定項目</option>
              <option value="single">單一項目匯出</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] text-[#6E6C66] dark:text-[#9D9A93] mb-1">
              檔案格式
            </label>
            <select
              value={exportFormat}
              onChange={(e) => setExportFormat(e.target.value as ExportFormat)}
              aria-label="匯出格式"
              className="w-full px-3 py-2 rounded-md bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4]"
            >
              <option value="zip">ZIP 完整壓縮備份（含原始圖片與文件檔案）</option>
              <option value="json">JSON 完整可攜資料檔（內嵌編碼附件）</option>
              <option value="txt">TXT 純文字可讀摘要檔</option>
            </select>
          </div>
        </div>

        {exportScope === 'category' && (
          <div className="flex flex-wrap gap-3 p-3 rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/8 dark:border-white/10 text-xs">
            {(
              [
                ['canvas', 'Messy Space 素材'],
                ['chat', 'Chat with buddies 對話'],
                ['archive', '外部 AI 對話紀錄庫'],
                ['preview', 'Creative Preview'],
                ['settings', '設定與連接架構'],
              ] as Array<[ExportCategory, string]>
            ).map(([cat, label]) => (
              <label key={cat} className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={exportCategories.includes(cat)}
                  onChange={() => toggleCategory(cat)}
                  className="accent-[#2F5E4E]"
                />
                <span className="text-[#1E1F1C] dark:text-[#ECEAE4]">{label}</span>
              </label>
            ))}
          </div>
        )}

        {(exportScope === 'single' || exportScope === 'selected') && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <div className="rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/8 dark:border-white/10 p-3 max-h-40 overflow-y-auto space-y-1.5">
              <div className="font-medium text-[#1E1F1C] dark:text-[#ECEAE4]">
                Messy Space
              </div>
              {canvasItems.map((it) => (
                <label key={it.id} className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={selExportCanvas.includes(it.id)}
                    onChange={() => {
                      if (exportScope === 'single') {
                        setSelExportChat([]);
                        setSelExportArchive([]);
                      }
                      toggleIdInList(
                        it.id,
                        selExportCanvas,
                        setSelExportCanvas,
                        exportScope === 'single'
                      );
                    }}
                    className="accent-[#2F5E4E]"
                  />
                  <span className="truncate text-[#4F4D47] dark:text-[#C2BEB5]">
                    {it.title || it.fileName || it.id}
                  </span>
                </label>
              ))}
            </div>

            <div className="rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/8 dark:border-white/10 p-3 max-h-40 overflow-y-auto space-y-1.5">
              <div className="font-medium text-[#1E1F1C] dark:text-[#ECEAE4]">
                Chat with buddies
              </div>
              {chatThreads.map((t) => (
                <label key={t.id} className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={selExportChat.includes(t.id)}
                    onChange={() => {
                      if (exportScope === 'single') {
                        setSelExportCanvas([]);
                        setSelExportArchive([]);
                      }
                      toggleIdInList(
                        t.id,
                        selExportChat,
                        setSelExportChat,
                        exportScope === 'single'
                      );
                    }}
                    className="accent-[#2F5E4E]"
                  />
                  <span className="truncate text-[#4F4D47] dark:text-[#C2BEB5]">
                    {t.title}
                  </span>
                </label>
              ))}
            </div>

            <div className="rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/8 dark:border-white/10 p-3 max-h-40 overflow-y-auto space-y-1.5">
              <div className="font-medium text-[#1E1F1C] dark:text-[#ECEAE4]">
                外部 AI 對話紀錄庫
              </div>
              {archiveRecords.map((a) => (
                <label key={a.id} className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={selExportArchive.includes(a.id)}
                    onChange={() => {
                      if (exportScope === 'single') {
                        setSelExportCanvas([]);
                        setSelExportChat([]);
                      }
                      toggleIdInList(
                        a.id,
                        selExportArchive,
                        setSelExportArchive,
                        exportScope === 'single'
                      );
                    }}
                    className="accent-[#2F5E4E]"
                  />
                  <span className="truncate text-[#4F4D47] dark:text-[#C2BEB5]">
                    {a.title}
                  </span>
                </label>
              ))}
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <button
            type="button"
            disabled={
              exportBusy ||
              ((exportScope === 'single' || exportScope === 'selected') &&
                totalExportSelectedCount === 0)
            }
            onClick={() => void handleRunExport()}
            className="flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-[#EFECE5] dark:bg-[#2A2C29] hover:bg-[#E5E0D5] dark:hover:bg-[#353733] text-[#1E1F1C] dark:text-[#ECEAE4] disabled:opacity-40 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{exportBusy ? '正在打包匯出⋯' : '匯出資料'}</span>
          </button>

          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="flex items-center gap-1.5 px-3 py-2 text-xs rounded-lg border border-[#1E1F1C]/15 dark:border-white/15 text-[#5D5B55] dark:text-[#A8A49B] hover:text-red-700 dark:hover:text-red-400 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>重置為示範資料</span>
            </button>
          ) : (
            <div className="flex items-center gap-2 text-xs">
              <span className="text-red-800 dark:text-red-300">
                確定清除目前本機修改並恢復示範資料？
              </span>
              <button
                type="button"
                onClick={() => {
                  void onResetDemoData();
                  setConfirmReset(false);
                }}
                className="px-2.5 py-1.5 rounded bg-red-700 text-white cursor-pointer"
              >
                確定重置
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="px-2.5 py-1.5 rounded bg-white dark:bg-[#171816] border border-[#1E1F1C]/15 dark:border-white/15 cursor-pointer"
              >
                取消
              </button>
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
