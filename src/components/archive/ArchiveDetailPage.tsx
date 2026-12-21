import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Archive,
  ArchiveRestore,
  Bot,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  FileText,
  Folder,
  FolderKanban,
  History,
  Pencil,
  Plus,
  Replace,
  RotateCcw,
  Search,
  Shield,
  ShieldOff,
  Sparkles,
  Star,
  StickyNote,
  Tag,
  Trash2,
  Undo2,
  User,
  Wand2,
  X,
} from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext';
import {
  AiConnectionProfile,
  AiFeatureRouting,
  AppLanguage,
  ArchiveBeautifiedData,
  ArchiveFolder,
  ArchiveMessage,
  ArchiveProject,
  ArchiveRecord,
  ArchiveTableSourceMap,
  ArchiveTag,
  ContentStatus,
  MessageAnnotation,
} from '../../types/models';
import {
  listEligibleBeautifyProfiles,
  runAiAssistedBeautification,
} from '../../services/aiBeautifierService';
import { beautifyArchiveRecord } from '../../services/archiveBeautifier';
import { getExternalPlatformLabels } from '../../services/archiveImporter';
import { isAiModeRuntimeAllowed } from '../../services/workspaceMode';
import {
  DEFAULT_BUDDY_ID,
  isArchiveMessageAuthorisedForBuddy,
  isArchiveWholeAuthorisedForBuddy,
} from '../../services/buddyContextService';
import {
  normalizeSearchQuery,
  stepSearchMatchIndex,
} from '../../utils/archiveSearch';
import {
  ArchiveReplaceScope,
  ReplaceHistoryEntry,
  buildReplaceAllPreview,
  findReplaceMatchesInScope,
  getScopedTextItems,
  replaceAllMatchesInScope,
  replaceSingleMatchInScope,
  restoreReplaceHistoryEntry,
} from '../../utils/archiveReplace';
import { copyTextToClipboard } from '../../utils/clipboard';
import {
  formatArchiveRecordAsJson,
  formatArchiveRecordAsTxt,
  resolveReadableArchiveTranscript,
  sanitizeExportFilename,
} from '../../utils/conversationFormatter';
import { formatFullDateTime } from '../../utils/formatters';
import { MessageAnnotationsBlock } from '../shared/MessageAnnotationsBlock';
import {
  HighlightedPlainText,
  ReadableMessageBody,
} from '../shared/ReadableMessageBody';

function getReaderEnhanceLabels(lang: AppLanguage) {
  if (lang === 'zh-TW') {
    return {
      beautifyBtn: '一鍵美化排版',
      rebeautifyBtn: '重新美化',
      clearBeautifyBtn: '移除美化檢視',
      beautifiedTab: '美化排版',
      readableTab: '標準檢視',
      rawTab: '原始內容',
      searchPlaceholder: '搜尋此對話內容…',
      searchAria: '搜尋此對話',
      prevMatch: '上一個符合項目',
      nextMatch: '下一個符合項目',
      clearSearch: '清除搜尋',
      noMatches: '無符合項目',
      structuredTitle: '已保留原始結構化資料',
      structuredDesc:
        '此美化檢視來自匯入的 JSON 結構化對話資料，未改動任何原文、順序或權限。',
      plaintextTitle: '依純文字保守還原排版',
      plaintextDesc:
        '僅依據明顯的換行、項目符號、編號與標題線索重建排版，未刪減或改寫任何文字。若部分段落不確定，建議切換至「原始內容」核對。',
      inspectRawBtn: '檢視原始內容',
      rawNotice: '顯示未經美化改動的原始訊息內容（仍支援搜尋與高亮）。',
      beautifyDoneNotice: '已產生獨立的美化排版檢視，原始資料與權限皆完整保留。',
      statsSummary: (h: number, l: number, q: number, t: number, c: number, a: number, at: number) =>
        [
          h > 0 ? `${h} 標題` : '',
          l > 0 ? `${l} 清單` : '',
          q > 0 ? `${q} 引用` : '',
          t > 0 ? `${t} 表格` : '',
          c > 0 ? `${c} 程式碼區塊` : '',
          a > 0 ? `${a} 段落保守保留` : '',
          at > 0 ? `${at} 疑似表格因欄位不明確已保留原文` : '',
        ]
          .filter(Boolean)
          .join(' · '),
      uncertainBadge: '含不確定段落',
      localOnlyBadge: '本機運算・未上傳 AI',
      aiAssistedTitle: 'AI 輔助結構化排版（已預覽確認）',
      aiAssistedDesc:
        '此美化檢視經由使用者主動選擇的模型輔助還原結構，並通過預覽確認後儲存。原始訊息、順序與權限皆未改動。',
      originalNotice: '顯示解碼後的純文字原文（未套用美化排版結構，方便與「美化排版」對照差異）。',
      modeDeterministicTitle: '確定性排版（推薦・零 AI）',
      modeDeterministicDesc: '100% 本機即時還原標題、巢狀清單、引用、程式碼與表格（含 ASCII 框線表），絕不上傳資料。',
      modeAiTitle: 'AI 輔助排版（需預覽確認）',
      modeAiDesc: '優先使用本機模型（Ollama / LM Studio）協助辨識混亂純文字結構。禁止改寫或刪減文字，完成後先預覽再決定是否套用。',
      localModelBadge: '本機模型',
      externalModelBadge: '外部端點',
      selectModelLabel: '選擇模型端點',
      runAiBtn: '開始分析並預覽',
      noAiConfigured: '尚未設定可用的本機或外部模型端點。不會自動切換至外部服務，請前往「設定 → AI 連線設定」新增 Ollama / LM Studio，或改用確定性排版。',
      antiAiBlocked: '目前已啟用反 AI 模式，請改用「確定性排版」。',
      aiRunningText: (cur: number, total: number) => `正在分析對話結構（${cur} / ${total}）…`,
      cancelBtn: '取消',
      previewTitle: 'AI 輔助排版預覽',
      previewSubtitle: '請核對以下結構化排版結果。只有點擊「接受並套用」後才會更新美化檢視；原始資料永遠不會被改寫。',
      previewProposedTab: '預覽美化結果',
      previewOriginalTab: '對照原文',
      previewAcceptBtn: '接受並套用',
      previewRejectBtn: '捨棄並保留原狀',
      previewRerunBtn: '重新執行',
      previewWarningsTitle: '注意事項與待確認項目',
      wordingPassBadge: '文字完整度檢核通過',
      wordingWarnBadge: (sim: number) => `偵測到文字差異（相似度 ${Math.round(sim * 100)}%）請核對原文`,
      sourceMapToggle: (count: number) => `檢視表格來源對應（${count} 個表格）`,
      methodLabels: {
        markdown: 'Markdown 表格',
        pipe: '管線分隔',
        tab: 'Tab 分隔',
        ascii_box: 'ASCII 框線表',
        aligned_columns: '空白對齊欄位',
        ai_inferred: 'AI 推測結構',
      } as Record<ArchiveTableSourceMap['method'], string>,
      tableSourceRowLabel: (idx: number) => `表格 #${idx + 1}`,
      confidenceHigh: '高信心',
      confidenceMedium: '中信心（請核對）',
      copyFailed: '複製失敗',
      caseSensitiveLabel: 'Aa',
      caseSensitiveTitle: '區分大小寫',
      replaceToggle: '取代',
      replaceToggleTitle: '展開搜尋與取代',
      replacePlaceholder: '取代為…（純文字，非正規表達式）',
      replaceAria: '取代文字',
      findNextBtn: '下一個',
      findPrevBtn: '上一個',
      replaceBtn: '取代',
      replaceAllBtn: '全部取代',
      closeReplace: '收合取代',
      scopeLabel: '套用範圍',
      scopeConversation: '對話工作副本',
      scopeBeautified: '美化排版檢視',
      scopeNotes: '個人筆記與註記',
      scopeNoticeConversation: '僅修改工作副本，原始匯入訊息與 raw_json 永久保留不變，可隨時檢視或還原。',
      scopeNoticeBeautified: '僅修改美化排版顯示文字，不影響原始訊息、工作副本或個人筆記。',
      scopeNoticeNotes: '僅修改此對話的個人筆記與訊息註記，絕不影響其他對話。',
      undoBtn: '復原',
      historyBtn: '變更紀錄',
      historyEmpty: '本次檢視尚無取代紀錄。',
      confirmReplaceTitle: (count: number, affected: number) =>
        `確認全部取代：將取代 ${count} 處（影響 ${affected} 個項目）`,
      confirmReplaceDesc: '此操作將以純文字執行，不觸發 AI，完成後可一鍵復原。',
      confirmReplaceBtn: '確認取代',
      cancelReplaceBtn: '取消',
      replacedSingleMsg: (count: number) => `已取代 ${count} 處。`,
      replacedAllMsg: (count: number, affected: number) =>
        `已全部取代 ${count} 處（影響 ${affected} 個項目），可隨時復原。`,
      skippedSepMsg: (skipped: number) =>
        `已跳過 ${skipped} 處 Markdown 表格分隔列（| --- |）以保護排版。`,
      escapedPipesMsg: '已自動將表格儲存格中的 | 轉義為 \\|，確保欄位對齊。',
      undoneMsg: '已復原上一次取代變更。',
      restoredOriginalMsg: '已將工作副本還原為原始匯入內容（可復原）。',
      restoreOriginalBtn: '還原為原始內容',
      noNotesTargetMsg: '此對話目前沒有可取代的個人筆記或訊息註記。',
      samplePreviewTitle: '變更預覽（前幾筆）',
      matchesInScope: (count: number) => `範圍內 ${count} 處`,
      beautifiedRequiredHint: '請先執行美化排版',
      clearBtnLabel: '清除',
      undoCountLabel: (count: number) => `復原（${count}）`,
    };
  }
  if (lang === 'zh-CN') {
    return {
      beautifyBtn: '一键美化排版',
      rebeautifyBtn: '重新美化',
      clearBeautifyBtn: '移除美化视图',
      beautifiedTab: '美化排版',
      readableTab: '标准视图',
      rawTab: '原始内容',
      searchPlaceholder: '搜索此对话内容…',
      searchAria: '搜索此对话',
      prevMatch: '上一个匹配项',
      nextMatch: '下一个匹配项',
      clearSearch: '清除搜索',
      noMatches: '无匹配项',
      structuredTitle: '已保留原始结构化数据',
      structuredDesc:
        '此美化视图来自导入的 JSON 结构化对话数据，未改动任何原文、顺序或权限。',
      plaintextTitle: '依纯文本保守还原排版',
      plaintextDesc:
        '仅依据明显的换行、列表与标题线索重建排版，未删减或改写任何文字。若部分段落不确定，建议切换至「原始内容」核对。',
      inspectRawBtn: '查看原始内容',
      rawNotice: '显示未经美化改动的原始消息内容（仍支持搜索与高亮）。',
      beautifyDoneNotice: '已生成独立的美化排版视图，原始数据与权限均完整保留。',
      statsSummary: (h: number, l: number, q: number, t: number, c: number, a: number, at: number) =>
        [
          h > 0 ? `${h} 标题` : '',
          l > 0 ? `${l} 列表` : '',
          q > 0 ? `${q} 引用` : '',
          t > 0 ? `${t} 表格` : '',
          c > 0 ? `${c} 代码块` : '',
          a > 0 ? `${a} 段落保守保留` : '',
          at > 0 ? `${at} 疑似表格因列边界不明确已保留原文` : '',
        ]
          .filter(Boolean)
          .join(' · '),
      uncertainBadge: '含不确定段落',
      localOnlyBadge: '本地处理・未上传 AI',
      aiAssistedTitle: 'AI 辅助结构化排版（已预览确认）',
      aiAssistedDesc:
        '此美化视图由用户主动选择的模型辅助还原结构，并经预览确认后保存。原始消息、顺序与权限均未改动。',
      originalNotice: '显示解码后的纯文本原文（未套用美化排版结构，便于与“美化排版”对照差异）。',
      modeDeterministicTitle: '确定性排版（推荐・零 AI）',
      modeDeterministicDesc: '100% 本地即时还原标题、嵌套列表、引用、代码与表格（含 ASCII 框线表），绝不上传数据。',
      modeAiTitle: 'AI 辅助排版（需预览确认）',
      modeAiDesc: '优先使用本地模型（Ollama / LM Studio）协助识别混乱纯文本结构。禁止改写或删减文字，完成后先预览再决定是否应用。',
      localModelBadge: '本地模型',
      externalModelBadge: '外部端点',
      selectModelLabel: '选择模型端点',
      runAiBtn: '开始分析并预览',
      noAiConfigured: '尚未配置可用的本地或外部模型端点。不会自动切换至外部服务，请前往“设置 → AI 连接设置”配置 Ollama / LM Studio，或使用确定性排版。',
      antiAiBlocked: '当前已启用反 AI 模式，请改用“确定性排版”。',
      aiRunningText: (cur: number, total: number) => `正在分析对话结构（${cur} / ${total}）…`,
      cancelBtn: '取消',
      previewTitle: 'AI 辅助排版预览',
      previewSubtitle: '请核对以下结构化排版结果。只有点击“接受并应用”后才会更新美化视图；原始数据不会被改写。',
      previewProposedTab: '预览美化结果',
      previewOriginalTab: '对照原文',
      previewAcceptBtn: '接受并应用',
      previewRejectBtn: '舍弃并保留原状',
      previewRerunBtn: '重新执行',
      previewWarningsTitle: '注意事项与待确认项',
      wordingPassBadge: '文字完整度校验通过',
      wordingWarnBadge: (sim: number) => `检测到文字差异（相似度 ${Math.round(sim * 100)}%）请核对原文`,
      sourceMapToggle: (count: number) => `查看表格来源映射（${count} 个表格）`,
      methodLabels: {
        markdown: 'Markdown 表格',
        pipe: '管道分隔',
        tab: 'Tab 分隔',
        ascii_box: 'ASCII 框线表',
        aligned_columns: '空格对齐列',
        ai_inferred: 'AI 推测结构',
      } as Record<ArchiveTableSourceMap['method'], string>,
      tableSourceRowLabel: (idx: number) => `表格 #${idx + 1}`,
      confidenceHigh: '高信心',
      confidenceMedium: '中信心（请核对）',
      copyFailed: '复制失败',
      caseSensitiveLabel: 'Aa',
      caseSensitiveTitle: '区分大小写',
      replaceToggle: '替换',
      replaceToggleTitle: '展开查找与替换',
      replacePlaceholder: '替换为…（纯文本，非正则表达式）',
      replaceAria: '替换文本',
      findNextBtn: '下一个',
      findPrevBtn: '上一个',
      replaceBtn: '替换',
      replaceAllBtn: '全部替换',
      closeReplace: '收起替换',
      scopeLabel: '作用范围',
      scopeConversation: '对话工作副本',
      scopeBeautified: '美化排版视图',
      scopeNotes: '个人笔记与批注',
      scopeNoticeConversation: '仅修改工作副本，原始导入消息与 raw_json 永久保留不变，可随时查看或恢复。',
      scopeNoticeBeautified: '仅修改美化排版显示文本，不影响原始消息、工作副本或个人笔记。',
      scopeNoticeNotes: '仅修改此对话的个人笔记与消息批注，绝不影响其他对话。',
      undoBtn: '撤销',
      historyBtn: '变更记录',
      historyEmpty: '本次查看尚无替换记录。',
      confirmReplaceTitle: (count: number, affected: number) =>
        `确认全部替换：将替换 ${count} 处（影响 ${affected} 个项目）`,
      confirmReplaceDesc: '此操作按纯文本执行，不调用 AI，完成后可一键撤销。',
      confirmReplaceBtn: '确认替换',
      cancelReplaceBtn: '取消',
      replacedSingleMsg: (count: number) => `已替换 ${count} 处。`,
      replacedAllMsg: (count: number, affected: number) =>
        `已全部替换 ${count} 处（影响 ${affected} 个项目），可随时撤销。`,
      skippedSepMsg: (skipped: number) =>
        `已跳过 ${skipped} 处 Markdown 表格分隔行（| --- |）以保护排版。`,
      escapedPipesMsg: '已自动将表格单元格中的 | 转义为 \\|，确保列对齐。',
      undoneMsg: '已撤销上一次替换变更。',
      restoredOriginalMsg: '已将工作副本恢复为原始导入内容（可撤销）。',
      restoreOriginalBtn: '恢复原始内容',
      noNotesTargetMsg: '此对话目前没有可替换的个人笔记或消息批注。',
      samplePreviewTitle: '变更预览（前几条）',
      matchesInScope: (count: number) => `范围内 ${count} 处`,
      beautifiedRequiredHint: '请先执行美化排版',
      clearBtnLabel: '清除',
      undoCountLabel: (count: number) => `撤销（${count}）`,
    };
  }
  if (lang === 'ja') {
    return {
      beautifyBtn: '会話を整形',
      rebeautifyBtn: '再整形',
      clearBeautifyBtn: '整形表示を削除',
      beautifiedTab: '整形表示',
      readableTab: '標準表示',
      rawTab: '原本 / Raw',
      searchPlaceholder: 'この会話を検索…',
      searchAria: '会話内検索',
      prevMatch: '前の一致',
      nextMatch: '次の一致',
      clearSearch: '検索をクリア',
      noMatches: '一致なし',
      structuredTitle: '構造化ソースデータを保持しました',
      structuredDesc:
        'JSON の構造化データから元の文章・順序・権限を変更せずに表示しています。',
      plaintextTitle: 'プレーンテキストから控えめに復元',
      plaintextDesc:
        '改行・箇条書き・番号・見出しの手がかりのみを使って整形しました。本文は変更していません。不明確な箇所は「原本 / Raw」で確認してください。',
      inspectRawBtn: '原本を確認',
      rawNotice: '未加工の元メッセージを表示中（検索・ハイライト対応）。',
      beautifyDoneNotice: '別の整形表示を保存しました。元データと権限は保持されています。',
      statsSummary: (h: number, l: number, q: number, t: number, c: number, a: number, at: number) =>
        [
          h > 0 ? `見出し ${h}` : '',
          l > 0 ? `リスト ${l}` : '',
          q > 0 ? `引用 ${q}` : '',
          t > 0 ? `表 ${t}` : '',
          c > 0 ? `コード ${c}` : '',
          a > 0 ? `本文保持 ${a}` : '',
          at > 0 ? `不明確な表形式 ${at} 件を原文保持` : '',
        ]
          .filter(Boolean)
          .join(' · '),
      uncertainBadge: '要確認箇所あり',
      localOnlyBadge: 'ローカル処理・AI送信なし',
      aiAssistedTitle: 'AI 補助による構造整形（プレビュー確認済み）',
      aiAssistedDesc:
        '選択したモデルで構造のみを復元し、プレビュー確認後に保存されました。原文・順序・権限は変更されていません。',
      originalNotice: '構造化整形を適用していないプレーンテキストを表示中（「整形表示」と比較できます）。',
      modeDeterministicTitle: '決定論的整形（推奨・AIなし）',
      modeDeterministicDesc: '100% ローカル処理で見出し・入れ子リスト・引用・コード・表（ASCII 罫線表含む）を即座に復元します。',
      modeAiTitle: 'AI 補助整形（適用前プレビュー）',
      modeAiDesc: 'ローカルモデル（Ollama / LM Studio）を優先使用して乱れたテキストの構造を復元します。言い換え禁止・確認後に適用。',
      localModelBadge: 'ローカルモデル',
      externalModelBadge: '外部エンドポイント',
      selectModelLabel: 'モデルを選択',
      runAiBtn: '解析してプレビュー',
      noAiConfigured: '利用可能なローカル／外部モデルがありません。外部サービスへ自動フォールバックしません。「設定 → AI 接続設定」で構成してください。',
      antiAiBlocked: '反 AI モードが有効です。「決定論的整形」をご利用ください。',
      aiRunningText: (cur: number, total: number) => `構造を解析中（${cur} / ${total}）…`,
      cancelBtn: 'キャンセル',
      previewTitle: 'AI 補助整形プレビュー',
      previewSubtitle: '適用前に結果を確認してください。「承認して適用」を押すまで元データは変更されません。',
      previewProposedTab: '整形プレビュー',
      previewOriginalTab: '原文と比較',
      previewAcceptBtn: '承認して適用',
      previewRejectBtn: '破棄して維持',
      previewRerunBtn: '再実行',
      previewWarningsTitle: '確認が必要な項目',
      wordingPassBadge: '本文保持チェック通過',
      wordingWarnBadge: (sim: number) => `文章差異を検出（類似度 ${Math.round(sim * 100)}%）原文を確認してください`,
      sourceMapToggle: (count: number) => `表のソース対応を表示（${count} 件）`,
      methodLabels: {
        markdown: 'Markdown 表',
        pipe: 'パイプ区切り',
        tab: 'タブ区切り',
        ascii_box: 'ASCII 罫線表',
        aligned_columns: 'スペース整列列',
        ai_inferred: 'AI 推定構造',
      } as Record<ArchiveTableSourceMap['method'], string>,
      tableSourceRowLabel: (idx: number) => `表 #${idx + 1}`,
      confidenceHigh: '高信頼',
      confidenceMedium: '中信頼（要確認）',
      copyFailed: 'コピー失敗',
      caseSensitiveLabel: 'Aa',
      caseSensitiveTitle: '大文字・小文字を区別',
      replaceToggle: '置換',
      replaceToggleTitle: '検索と置換を開く',
      replacePlaceholder: '置換後…（リテラル文字列）',
      replaceAria: '置換後のテキスト',
      findNextBtn: '次へ',
      findPrevBtn: '前へ',
      replaceBtn: '置換',
      replaceAllBtn: 'すべて置換',
      closeReplace: '置換を閉じる',
      scopeLabel: '編集対象',
      scopeConversation: '作業用コピー',
      scopeBeautified: '整形表示',
      scopeNotes: 'メモと注釈',
      scopeNoticeConversation: '作業用コピーのみ更新します。原本メッセージと raw_json は変更されません。',
      scopeNoticeBeautified: '整形表示のテキストのみ更新します。原本・作業用コピー・メモは変更されません。',
      scopeNoticeNotes: 'この会話の個人メモとメッセージ注釈のみ更新します。',
      undoBtn: '元に戻す',
      historyBtn: '変更履歴',
      historyEmpty: 'この表示中の置換履歴はありません。',
      confirmReplaceTitle: (count: number, affected: number) =>
        `一括置換の確認：${count} 件（${affected} 項目）を置換`,
      confirmReplaceDesc: 'AI を使わずローカルでリテラル置換を実行します。後で元に戻せます。',
      confirmReplaceBtn: '置換を実行',
      cancelReplaceBtn: 'キャンセル',
      replacedSingleMsg: (count: number) => `${count} 件置換しました。`,
      replacedAllMsg: (count: number, affected: number) =>
        `${count} 件（${affected} 項目）を一括置換しました。いつでも元に戻せます。`,
      skippedSepMsg: (skipped: number) =>
        `Markdown 表の区切り行（| --- |）内の ${skipped} 件はスキップしました。`,
      escapedPipesMsg: '表セル内の | は \\| に自動エスケープされました。',
      undoneMsg: '直前の置換を元に戻しました。',
      restoredOriginalMsg: '作業用コピーを原本に戻しました（元に戻す可能）。',
      restoreOriginalBtn: '原本に戻す',
      noNotesTargetMsg: 'この会話には置換対象のメモや注釈がありません。',
      samplePreviewTitle: '変更プレビュー（一部）',
      matchesInScope: (count: number) => `対象内 ${count} 件`,
      beautifiedRequiredHint: '先に整形表示を作成してください',
      clearBtnLabel: 'クリア',
      undoCountLabel: (count: number) => `戻す (${count})`,
    };
  }
  if (lang === 'ko') {
    return {
      beautifyBtn: '대화 서식 정리',
      rebeautifyBtn: '다시 정리',
      clearBeautifyBtn: '정리 보기 제거',
      beautifiedTab: '서식 정리',
      readableTab: '기본 보기',
      rawTab: '원본 / Raw',
      searchPlaceholder: '이 대화에서 검색…',
      searchAria: '대화 내 검색',
      prevMatch: '이전 일치',
      nextMatch: '다음 일치',
      clearSearch: '검색 지우기',
      noMatches: '일치 없음',
      structuredTitle: '구조화된 원본 데이터를 유지했습니다',
      structuredDesc:
        'JSON 구조화 데이터를 기반으로 원문, 순서, 권한을 변경하지 않고 표시합니다.',
      plaintextTitle: '일반 텍스트에서 보수적으로 복원',
      plaintextDesc:
        '명확한 줄바꿈, 목록, 제목 단서만 사용해 서식을 복원했으며 원문은 변경하지 않았습니다. 불확실한 부분은 원본 보기에서 확인하세요.',
      inspectRawBtn: '원본 확인',
      rawNotice: '가공되지 않은 원본 메시지를 표시합니다(검색 및 강조 지원).',
      beautifyDoneNotice: '별도의 서식 정리 보기가 저장되었습니다. 원본과 권한은 그대로 유지됩니다.',
      statsSummary: (h: number, l: number, q: number, t: number, c: number, a: number, at: number) =>
        [
          h > 0 ? `제목 ${h}` : '',
          l > 0 ? `목록 ${l}` : '',
          q > 0 ? `인용 ${q}` : '',
          t > 0 ? `표 ${t}` : '',
          c > 0 ? `코드 ${c}` : '',
          a > 0 ? `보존 문단 ${a}` : '',
          at > 0 ? `모호한 표 형식 ${at}개 원문 유지` : '',
        ]
          .filter(Boolean)
          .join(' · '),
      uncertainBadge: '확인 필요',
      localOnlyBadge: '로컬 처리・AI 전송 없음',
      aiAssistedTitle: 'AI 보조 구조 정리 (미리보기 확인 완료)',
      aiAssistedDesc:
        '선택한 모델로 구조만 복원한 뒤 미리보기에서 승인하여 저장했습니다. 원문, 순서, 권한은 변경되지 않았습니다.',
      originalNotice: '서식 정리가 적용되지 않은 일반 텍스트 원문을 표시합니다 (서식 정리 보기와 비교 가능).',
      modeDeterministicTitle: '결정론적 정리 (권장 · AI 없음)',
      modeDeterministicDesc: '100% 로컬에서 제목, 중첩 목록, 인용, 코드, 표(ASCII 박스 표 포함)를 즉시 복원합니다.',
      modeAiTitle: 'AI 보조 정리 (적용 전 미리보기)',
      modeAiDesc: '로컬 모델(Ollama / LM Studio)을 우선 사용하여 복잡한 텍스트 구조를 복원합니다. 원문 변형 금지 · 확인 후 적용.',
      localModelBadge: '로컬 모델',
      externalModelBadge: '외부 엔드포인트',
      selectModelLabel: '모델 선택',
      runAiBtn: '분석 및 미리보기',
      noAiConfigured: '사용 가능한 로컬 또는 외부 모델이 없습니다. 외부 서비스로 자동 전환하지 않습니다. 설정 → AI 연결 설정에서 구성해 주세요.',
      antiAiBlocked: '반 AI 모드가 활성화되어 있습니다. 결정론적 정리를 사용해 주세요.',
      aiRunningText: (cur: number, total: number) => `대화 구조 분석 중 (${cur} / ${total})…`,
      cancelBtn: '취소',
      previewTitle: 'AI 보조 서식 정리 미리보기',
      previewSubtitle: '적용 전 결과를 확인하세요. "수락 및 적용"을 누르기 전까지 원본 데이터는 변경되지 않습니다.',
      previewProposedTab: '정리 결과 미리보기',
      previewOriginalTab: '원문 비교',
      previewAcceptBtn: '수락 및 적용',
      previewRejectBtn: '버리고 유지',
      previewRerunBtn: '다시 실행',
      previewWarningsTitle: '확인 필요 항목',
      wordingPassBadge: '원문 보존 검증 통과',
      wordingWarnBadge: (sim: number) => `문구 차이 감지 (유사도 ${Math.round(sim * 100)}%) 원문을 확인하세요`,
      sourceMapToggle: (count: number) => `표 원본 매핑 보기 (${count}개)`,
      methodLabels: {
        markdown: 'Markdown 표',
        pipe: '파이프 구분',
        tab: '탭 구분',
        ascii_box: 'ASCII 박스 표',
        aligned_columns: '공백 정렬 열',
        ai_inferred: 'AI 추정 구조',
      } as Record<ArchiveTableSourceMap['method'], string>,
      tableSourceRowLabel: (idx: number) => `표 #${idx + 1}`,
      confidenceHigh: '높은 신뢰도',
      confidenceMedium: '중간 신뢰도(확인 필요)',
      copyFailed: '복사 실패',
      caseSensitiveLabel: 'Aa',
      caseSensitiveTitle: '대소문자 구분',
      replaceToggle: '바꾸기',
      replaceToggleTitle: '찾기 및 바꾸기 열기',
      replacePlaceholder: '바꿀 내용… (일반 텍스트)',
      replaceAria: '바꿀 텍스트',
      findNextBtn: '다음',
      findPrevBtn: '이전',
      replaceBtn: '바꾸기',
      replaceAllBtn: '모두 바꾸기',
      closeReplace: '바꾸기 닫기',
      scopeLabel: '편집 범위',
      scopeConversation: '작업 사본',
      scopeBeautified: '서식 정리 보기',
      scopeNotes: '개인 메모 및 주석',
      scopeNoticeConversation: '작업 사본만 수정됩니다. 원본 메시지와 raw_json은 변경되지 않으며 언제든 복원할 수 있습니다.',
      scopeNoticeBeautified: '서식 정리 보기 텍스트만 수정됩니다. 원본, 작업 사본, 메모는 유지됩니다.',
      scopeNoticeNotes: '이 대화의 개인 메모와 메시지 주석만 수정됩니다.',
      undoBtn: '실행 취소',
      historyBtn: '변경 기록',
      historyEmpty: '아직 바꾸기 기록이 없습니다.',
      confirmReplaceTitle: (count: number, affected: number) =>
        `모두 바꾸기 확인: ${count}개 항목 변경 (${affected}개 영역)`,
      confirmReplaceDesc: 'AI 없이 로컬에서 일반 텍스트로 실행되며, 실행 취소할 수 있습니다.',
      confirmReplaceBtn: '바꾸기 확인',
      cancelReplaceBtn: '취소',
      replacedSingleMsg: (count: number) => `${count}개를 바꿨습니다.`,
      replacedAllMsg: (count: number, affected: number) =>
        `${count}개(${affected}개 영역)를 모두 바꿨습니다. 언제든 실행 취소할 수 있습니다.`,
      skippedSepMsg: (skipped: number) =>
        `Markdown 표 구분선(| --- |)의 ${skipped}개 항목은 건너뛰었습니다.`,
      escapedPipesMsg: '표 셀 안의 | 문자는 \\| 로 자동 이스케이프되었습니다.',
      undoneMsg: '이전 바꾸기 작업을 실행 취소했습니다.',
      restoredOriginalMsg: '작업 사본을 원본으로 복원했습니다(실행 취소 가능).',
      restoreOriginalBtn: '원본으로 복원',
      noNotesTargetMsg: '이 대화에는 바꿀 수 있는 메모나 주석이 없습니다.',
      samplePreviewTitle: '변경 미리보기',
      matchesInScope: (count: number) => `범위 내 ${count}개`,
      beautifiedRequiredHint: '먼저 서식 정리 보기를 생성하세요',
      clearBtnLabel: '지우기',
      undoCountLabel: (count: number) => `취소 (${count})`,
    };
  }
  return {
    beautifyBtn: 'Beautify Conversation',
    rebeautifyBtn: 'Re-beautify',
    clearBeautifyBtn: 'Remove beautified view',
    beautifiedTab: 'Beautified',
    readableTab: 'Original',
    rawTab: 'Raw Source',
    searchPlaceholder: 'Search in conversation…',
    searchAria: 'Search in conversation',
    prevMatch: 'Previous match',
    nextMatch: 'Next match',
    clearSearch: 'Clear search',
    noMatches: 'No matches',
    structuredTitle: 'Structured source preserved',
    structuredDesc:
      'Formatting is preserved directly from the structured JSON source. Original wording, order, metadata, and permissions are untouched.',
    plaintextTitle: 'Reconstructed conservatively from plain text',
    plaintextDesc:
      'Only clear line breaks, lists, quotes, code blocks, and headings were restored without rewriting or removing any text. Check Raw Source if formatting looks uncertain.',
    inspectRawBtn: 'View Raw Source',
    rawNotice: 'Showing unmodified original message text (search & highlight supported).',
    beautifyDoneNotice:
      'Saved a separate beautified view. Original imported messages and permissions remain untouched.',
    statsSummary: (h: number, l: number, q: number, t: number, c: number, a: number, at: number) =>
      [
        h > 0 ? `${h} heading${h === 1 ? '' : 's'}` : '',
        l > 0 ? `${l} list${l === 1 ? '' : 's'}` : '',
        q > 0 ? `${q} quote${q === 1 ? '' : 's'}` : '',
        t > 0 ? `${t} table${t === 1 ? '' : 's'}` : '',
        c > 0 ? `${c} code block${c === 1 ? '' : 's'}` : '',
        a > 0 ? `${a} kept as plain text` : '',
        at > 0 ? `${at} ambiguous table-like block${at === 1 ? '' : 's'} kept as text` : '',
      ]
        .filter(Boolean)
        .join(' · '),
    uncertainBadge: 'Review uncertain parts',
    localOnlyBadge: 'Local-only · No AI sent',
    aiAssistedTitle: 'AI-assisted structure recovery (previewed & approved)',
    aiAssistedDesc:
      'Recovered structure using your selected model and applied only after your review. Original wording, order, metadata, and permissions remain untouched.',
    originalNotice:
      'Showing decoded plain-text original wording without structural formatting (compare with Beautified to inspect improvements).',
    modeDeterministicTitle: 'Deterministic (Local · Instant · Zero AI)',
    modeDeterministicDesc:
      '100% offline formatting recovery for headings, nested lists, quotes, code blocks, and tables (pipe, tab, ASCII box, aligned columns).',
    modeAiTitle: 'AI-Assisted (Preview before applying)',
    modeAiDesc:
      'Prioritizes local models (Ollama / LM Studio) to recover structure in messy plain text. Never rewrites wording; preview before applying.',
    localModelBadge: 'Local Model',
    externalModelBadge: 'External Endpoint',
    selectModelLabel: 'Model endpoint',
    runAiBtn: 'Analyze & Preview',
    noAiConfigured:
      'No configured local or external AI endpoint is available. No silent fallback will occur. Add Ollama / LM Studio in Settings → AI Connections, or use Deterministic mode.',
    antiAiBlocked:
      'Anti-AI Mode is active. Use Deterministic (Local) mode instead.',
    aiRunningText: (cur: number, total: number) =>
      `Recovering structure (${cur} / ${total})…`,
    cancelBtn: 'Cancel',
    previewTitle: 'AI-Assisted Beautification Preview',
    previewSubtitle:
      'Review the proposed structure before applying. Your original conversation is never modified unless you click Accept & Apply.',
    previewProposedTab: 'Proposed Beautified Preview',
    previewOriginalTab: 'Original',
    previewAcceptBtn: 'Accept & Apply',
    previewRejectBtn: 'Reject & Keep Original',
    previewRerunBtn: 'Re-run',
    previewWarningsTitle: 'Warnings & review notes',
    wordingPassBadge: 'Wording preservation check passed',
    wordingWarnBadge: (sim: number) =>
      `Wording difference detected (${Math.round(sim * 100)}% similarity) — verify against Original`,
    sourceMapToggle: (count: number) =>
      `View table source mappings (${count} table${count === 1 ? '' : 's'})`,
    methodLabels: {
      markdown: 'Markdown table',
      pipe: 'Pipe-delimited',
      tab: 'Tab-delimited',
      ascii_box: 'ASCII box table',
      aligned_columns: 'Aligned columns',
      ai_inferred: 'AI-inferred structure',
    } as Record<ArchiveTableSourceMap['method'], string>,
    tableSourceRowLabel: (idx: number) => `Table #${idx + 1}`,
    confidenceHigh: 'High confidence',
    confidenceMedium: 'Medium confidence (verify)',
    copyFailed: 'Copy failed',
    caseSensitiveLabel: 'Aa',
    caseSensitiveTitle: 'Match case',
    replaceToggle: 'Replace',
    replaceToggleTitle: 'Open Find & Replace',
    replacePlaceholder: 'Replace with… (literal text)',
    replaceAria: 'Replacement text',
    findNextBtn: 'Next',
    findPrevBtn: 'Previous',
    replaceBtn: 'Replace',
    replaceAllBtn: 'Replace All',
    closeReplace: 'Close Replace',
    scopeLabel: 'Scope',
    scopeConversation: 'Working Copy',
    scopeBeautified: 'Beautified View',
    scopeNotes: 'Notes & Annotations',
    scopeNoticeConversation: 'Edits the working copy only. Original imported messages and raw_json remain untouched and restorable.',
    scopeNoticeBeautified: 'Edits beautified presentation text only. Original messages, working copy, and notes remain untouched.',
    scopeNoticeNotes: 'Edits personal notes and message annotations belonging strictly to this conversation.',
    undoBtn: 'Undo',
    historyBtn: 'History',
    historyEmpty: 'No replacement changes in this session yet.',
    confirmReplaceTitle: (count: number, affected: number) =>
      `Confirm Replace All: ${count} match${count === 1 ? '' : 'es'} across ${affected} item${affected === 1 ? '' : 's'}`,
    confirmReplaceDesc: 'Runs 100% locally with literal matching (no AI). Fully undoable.',
    confirmReplaceBtn: 'Confirm Replace All',
    cancelReplaceBtn: 'Cancel',
    replacedSingleMsg: (count: number) => `Replaced ${count} match.`,
    replacedAllMsg: (count: number, affected: number) =>
      `Replaced ${count} match${count === 1 ? '' : 'es'} across ${affected} item${affected === 1 ? '' : 's'}. You can undo anytime.`,
    skippedSepMsg: (skipped: number) =>
      `Skipped ${skipped} match${skipped === 1 ? '' : 'es'} inside Markdown table separator rows (| --- |).`,
    escapedPipesMsg: 'Pipes inside table cells were escaped as \\| to keep columns aligned.',
    undoneMsg: 'Undid the last replacement.',
    restoredOriginalMsg: 'Restored working copy to original imported messages (undoable).',
    restoreOriginalBtn: 'Restore Original',
    noNotesTargetMsg: 'This conversation has no notes or annotations to replace in.',
    samplePreviewTitle: 'Sample changes',
    matchesInScope: (count: number) => `${count} in scope`,
    beautifiedRequiredHint: 'Beautify conversation first',
    clearBtnLabel: 'Clear',
    undoCountLabel: (count: number) => `Undo (${count})`,
  };
}

interface ArchiveDetailPageProps {
  record: ArchiveRecord;
  projects: ArchiveProject[];
  folders: ArchiveFolder[];
  tags: ArchiveTag[];
  messageAnnotations?: MessageAnnotation[];
  aiConnections?: AiConnectionProfile[];
  aiFeatureRouting?: AiFeatureRouting[];
  initialSearchQuery?: string;
  onCreateTag: (name: string) => ArchiveTag | null;
  onEnterEditMode: () => void;
  onUpdateRecord: (updated: ArchiveRecord) => void;
  onDeleteRecord: (id: string) => void;
  onSaveAnnotation?: (ann: MessageAnnotation) => void;
  onDeleteAnnotation?: (id: string) => void;
}

export const ArchiveDetailPage: React.FC<ArchiveDetailPageProps> = ({
  record,
  projects,
  folders,
  tags,
  messageAnnotations = [],
  aiConnections = [],
  aiFeatureRouting = [],
  initialSearchQuery = '',
  onCreateTag,
  onEnterEditMode,
  onUpdateRecord,
  onDeleteRecord,
  onSaveAnnotation,
  onDeleteAnnotation,
}) => {
  const { language, t } = useI18n();
  const d = t.archive.detail;
  const rx = useMemo(() => getReaderEnhanceLabels(language), [language]);
  const platformLabels = useMemo(
    () => getExternalPlatformLabels(language),
    [language]
  );
  const [targetBuddyId, setTargetBuddyId] = useState<string>('__all__');

  const [viewVersion, setViewVersion] = useState<'working' | 'original'>(
    record.editedMessages ? 'working' : 'original'
  );
  const [readingMode, setReadingMode] = useState<'beautified' | 'readable' | 'raw'>(
    record.beautifiedData ? 'beautified' : 'readable'
  );
  const [beautifyNotice, setBeautifyNotice] = useState(false);

  // Beautify mode picker & optional AI-assisted beautification state
  const [beautifyMenuOpen, setBeautifyMenuOpen] = useState(false);
  const eligibleAiProfiles = useMemo(
    () => listEligibleBeautifyProfiles(aiConnections, aiFeatureRouting),
    [aiConnections, aiFeatureRouting]
  );
  const [selectedAiProfileId, setSelectedAiProfileId] = useState<string>('');
  const effectiveSelectedAiProfile = useMemo(() => {
    if (eligibleAiProfiles.length === 0) return null;
    return (
      eligibleAiProfiles.find((item) => item.profile.id === selectedAiProfileId) ??
      eligibleAiProfiles[0]
    );
  }, [eligibleAiProfiles, selectedAiProfileId]);
  const [aiRunning, setAiRunning] = useState(false);
  const [aiProgress, setAiProgress] = useState<{ current: number; total: number } | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiPreviewData, setAiPreviewData] = useState<ArchiveBeautifiedData | null>(null);
  const [previewTab, setPreviewTab] = useState<'proposed' | 'original'>('proposed');
  const [showSourceMaps, setShowSourceMaps] = useState(false);
  const aiAbortRef = useRef<AbortController | null>(null);
  const aiAllowedRuntime = isAiModeRuntimeAllowed();

  // In-conversation Search & Highlight + Find & Replace state
  const [searchQuery, setSearchQuery] = useState<string>(() =>
    normalizeSearchQuery(initialSearchQuery)
  );
  const [caseSensitive, setCaseSensitive] = useState<boolean>(false);
  const [replaceOpen, setReplaceOpen] = useState<boolean>(false);
  const [replaceText, setReplaceText] = useState<string>('');
  const [replaceScope, setReplaceScope] = useState<ArchiveReplaceScope>(
    record.beautifiedData ? 'beautified' : 'conversation'
  );
  const [replaceConfirmOpen, setReplaceConfirmOpen] = useState<boolean>(false);
  const [replaceFeedback, setReplaceFeedback] = useState<string | null>(null);
  const [replaceHistory, setReplaceHistory] = useState<ReplaceHistoryEntry[]>([]);
  const [showReplaceHistory, setShowReplaceHistory] = useState<boolean>(false);
  const pendingActiveMatchIndexRef = useRef<number | null>(null);

  const lastInitialSearchRef = useRef<string>(normalizeSearchQuery(initialSearchQuery));
  const [activeMatchIndex, setActiveMatchIndex] = useState<number>(-1);
  const [domMatchCount, setDomMatchCount] = useState<number>(0);
  const transcriptContainerRef = useRef<HTMLDivElement | null>(null);
  const prevQueryForResetRef = useRef<string>(
    `${normalizeSearchQuery(initialSearchQuery)}\x000`
  );

  useEffect(() => {
    const incoming = normalizeSearchQuery(initialSearchQuery);
    if (incoming !== lastInitialSearchRef.current) {
      lastInitialSearchRef.current = incoming;
      if (incoming) {
        setSearchQuery(incoming);
      }
    }
  }, [initialSearchQuery]);

  // Reset per-record Find & Replace transient state when switching conversations
  useEffect(() => {
    setReplaceConfirmOpen(false);
    setReplaceFeedback(null);
    setReplaceHistory([]);
    setShowReplaceHistory(false);
    setReplaceScope((prev) =>
      prev === 'beautified' && !record.beautifiedData ? 'conversation' : prev
    );
  }, [record.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const [copiedNotice, setCopiedNotice] = useState(false);
  const [copiedTurnKey, setCopiedTurnKey] = useState<string | null>(null);
  const [copyFailedTurnKey, setCopyFailedTurnKey] = useState<string | null>(null);
  const [buddyPermsOpen, setBuddyPermsOpen] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [summaryNotice, setSummaryNotice] = useState(false);
  const [showNotePanel, setShowNotePanel] = useState(Boolean(record.userNotes));
  const [confirmDeleteRecord, setConfirmDeleteRecord] = useState(false);

  // Selection mode state
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedMsgIds, setSelectedMsgIds] = useState<string[]>([]);
  const [confirmDeleteMessages, setConfirmDeleteMessages] = useState(false);
  const [inlineTagInput, setInlineTagInput] = useState('');

  const availableFolders = useMemo(() => {
    const recProjectId = record.projectId || null;
    if (!recProjectId) return folders;
    return folders.filter((f) => !f.projectId || f.projectId === recProjectId);
  }, [folders, record.projectId]);

  const recordTagIds = record.tagIds ?? [];
  const assignedTags = useMemo(
    () => tags.filter((tg) => recordTagIds.includes(tg.id)),
    [tags, recordTagIds]
  );
  const unassignedTags = useMemo(
    () => tags.filter((tg) => !recordTagIds.includes(tg.id)),
    [tags, recordTagIds]
  );

  const handleAssignProject = (nextProjectId: string) => {
    const normalizedProj = nextProjectId || null;
    const currentFolder = folders.find((f) => f.id === record.folderId);
    const keepFolder =
      !currentFolder ||
      !currentFolder.projectId ||
      currentFolder.projectId === normalizedProj;
    onUpdateRecord({
      ...record,
      projectId: normalizedProj,
      folderId: keepFolder ? record.folderId ?? null : null,
      projectAssignmentOrigin: 'manual',
      updatedAt: Date.now(),
    });
  };

  const handleAssignFolder = (nextFolderId: string) => {
    const normalizedFolderId = nextFolderId || null;
    const targetFolder = normalizedFolderId
      ? folders.find((f) => f.id === normalizedFolderId)
      : null;
    const nextProjectId =
      targetFolder && targetFolder.projectId
        ? targetFolder.projectId
        : record.projectId ?? null;
    onUpdateRecord({
      ...record,
      folderId: normalizedFolderId,
      projectId: nextProjectId,
      projectAssignmentOrigin:
        nextProjectId !== (record.projectId ?? null)
          ? 'manual'
          : record.projectAssignmentOrigin,
      updatedAt: Date.now(),
    });
  };

  const handleToggleTagOnRecord = (tagId: string) => {
    const exists = recordTagIds.includes(tagId);
    const nextTagIds = exists
      ? recordTagIds.filter((id) => id !== tagId)
      : [...recordTagIds, tagId];
    onUpdateRecord({
      ...record,
      tagIds: nextTagIds,
      updatedAt: Date.now(),
    });
  };

  const handleInlineAddTag = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = inlineTagInput.trim().replace(/^#/, '');
    if (!clean) return;
    const existing = tags.find(
      (tg) => tg.name.toLowerCase() === clean.toLowerCase()
    );
    const tagObj = existing ?? onCreateTag(clean);
    if (tagObj && !recordTagIds.includes(tagObj.id)) {
      onUpdateRecord({
        ...record,
        tagIds: [...recordTagIds, tagObj.id],
        updatedAt: Date.now(),
      });
    }
    setInlineTagInput('');
  };

  const hasEditedVersion = Boolean(record.editedMessages);
  const displayTitle =
    viewVersion === 'working' && record.editedTitle
      ? record.editedTitle
      : record.title;
  const displayMessages: ArchiveMessage[] =
    viewVersion === 'working' && record.editedMessages
      ? record.editedMessages
      : record.rawMessages;

  // Non-destructive render-time decoding for legacy single-blob JSON/TXT records
  const resolvedTranscript = useMemo(
    () =>
      resolveReadableArchiveTranscript(record, displayMessages, {
        userLabel: d.speakerUser,
        assistantLabel: platformLabels[record.sourcePlatform ?? 'other'] || d.speakerAi,
        systemLabel: d.speakerSystem,
      }),
    [record, displayMessages, d.speakerUser, d.speakerAi, d.speakerSystem, platformLabels]
  );

  const effectiveReadingMode: 'beautified' | 'readable' | 'raw' =
    readingMode === 'beautified' && !record.beautifiedData
      ? 'readable'
      : readingMode;

  const activeTurns = useMemo(() => {
    if (effectiveReadingMode === 'beautified' && record.beautifiedData) {
      return record.beautifiedData.turns;
    }
    return resolvedTranscript.turns;
  }, [effectiveReadingMode, record.beautifiedData, resolvedTranscript.turns]);

  const effectiveSearchQuery = useMemo(
    () => normalizeSearchQuery(searchQuery),
    [searchQuery]
  );

  // Keep DOM match count strictly synchronized with rendered <mark> elements
  useEffect(() => {
    if (!effectiveSearchQuery) {
      setDomMatchCount(0);
      setActiveMatchIndex(-1);
      prevQueryForResetRef.current = '';
      pendingActiveMatchIndexRef.current = null;
      return;
    }
    const container = transcriptContainerRef.current;
    const nodes = container
      ? container.querySelectorAll<HTMLElement>('[data-search-match-index]')
      : null;
    const count = nodes ? nodes.length : 0;
    setDomMatchCount(count);
    const searchKey = `${effectiveSearchQuery}\x00${caseSensitive ? '1' : '0'}`;
    const queryChanged = prevQueryForResetRef.current !== searchKey;
    prevQueryForResetRef.current = searchKey;

    if (count === 0) {
      pendingActiveMatchIndexRef.current = null;
      setActiveMatchIndex(-1);
    } else if (pendingActiveMatchIndexRef.current !== null) {
      const targetIdx = pendingActiveMatchIndexRef.current;
      pendingActiveMatchIndexRef.current = null;
      setActiveMatchIndex(
        targetIdx >= 0 && targetIdx < count ? targetIdx : 0
      );
    } else if (queryChanged) {
      setActiveMatchIndex(0);
    } else {
      setActiveMatchIndex((prev) =>
        prev < 0 || prev >= count ? 0 : prev
      );
    }
  }, [
    effectiveSearchQuery,
    caseSensitive,
    effectiveReadingMode,
    viewVersion,
    record.id,
    record.beautifiedData,
    record.editedMessages,
    record.userNotes,
    displayMessages.length,
    messageAnnotations,
  ]);

  // Smoothly scroll the active highlighted occurrence into view
  useEffect(() => {
    if (!effectiveSearchQuery || domMatchCount <= 0 || activeMatchIndex < 0) {
      return;
    }
    const container = transcriptContainerRef.current;
    if (!container) return;
    const target = container.querySelector<HTMLElement>(
      `[data-search-match-index="${activeMatchIndex}"]`
    );
    if (target && typeof target.scrollIntoView === 'function') {
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [activeMatchIndex, domMatchCount, effectiveReadingMode, effectiveSearchQuery]);

  const handleStepMatch = (direction: 'next' | 'prev') => {
    if (domMatchCount <= 0) return;
    setActiveMatchIndex((prev) =>
      stepSearchMatchIndex(prev, domMatchCount, direction)
    );
  };

  // Safe effective scope for Find & Replace (never targets missing beautified data)
  const effectiveReplaceScope: ArchiveReplaceScope =
    replaceScope === 'beautified' && !record.beautifiedData
      ? 'conversation'
      : replaceScope;

  const replaceScopeItems = useMemo(() => {
    if (!replaceOpen) return [];
    return getScopedTextItems(record, effectiveReplaceScope, messageAnnotations);
  }, [replaceOpen, record, effectiveReplaceScope, messageAnnotations]);

  const replaceScopeMatches = useMemo(() => {
    if (!replaceOpen || !effectiveSearchQuery) return [];
    return findReplaceMatchesInScope(replaceScopeItems, effectiveSearchQuery, {
      caseSensitive,
    });
  }, [replaceOpen, effectiveSearchQuery, replaceScopeItems, caseSensitive]);

  const replaceAllPreview = useMemo(() => {
    if (!replaceOpen || !effectiveSearchQuery) return null;
    return buildReplaceAllPreview(
      record,
      effectiveReplaceScope,
      effectiveSearchQuery,
      replaceText,
      { caseSensitive, annotations: messageAnnotations }
    );
  }, [
    replaceOpen,
    record,
    effectiveReplaceScope,
    effectiveSearchQuery,
    replaceText,
    caseSensitive,
    messageAnnotations,
  ]);

  const handleToggleReplacePanel = () => {
    setReplaceOpen((prev) => {
      const next = !prev;
      if (next) {
        setReplaceScope(
          effectiveReadingMode === 'beautified' && record.beautifiedData
            ? 'beautified'
            : 'conversation'
        );
        setReplaceConfirmOpen(false);
        setReplaceFeedback(null);
      } else {
        setReplaceConfirmOpen(false);
      }
      return next;
    });
  };

  const formatReplaceFeedback = (
    baseMsg: string,
    skippedSeparators: number,
    escapedTablePipes: boolean
  ) => {
    const parts = [baseMsg];
    if (skippedSeparators > 0) parts.push(rx.skippedSepMsg(skippedSeparators));
    if (escapedTablePipes) parts.push(rx.escapedPipesMsg);
    return parts.join(' ');
  };

  const handleReplaceSingle = () => {
    if (!effectiveSearchQuery || replaceScopeMatches.length === 0) return;
    setReplaceConfirmOpen(false);
    const targetIdx =
      activeMatchIndex >= 0 && activeMatchIndex < replaceScopeMatches.length
        ? activeMatchIndex
        : 0;
    const res = replaceSingleMatchInScope({
      record,
      annotations: messageAnnotations,
      scope: effectiveReplaceScope,
      findText: effectiveSearchQuery,
      replaceText,
      matchIndex: targetIdx,
      caseSensitive,
    });

    if (res.replacementsCount === 0 && res.skippedSeparators > 0) {
      pendingActiveMatchIndexRef.current = res.nextActiveMatchIndex;
      setActiveMatchIndex(res.nextActiveMatchIndex);
      setReplaceFeedback(rx.skippedSepMsg(res.skippedSeparators));
      return;
    }

    if (res.replacementsCount === 0 || !res.historyEntry) return;

    pendingActiveMatchIndexRef.current = res.nextActiveMatchIndex;
    onUpdateRecord(res.updatedRecord);
    if (res.updatedAnnotations.length > 0 && onSaveAnnotation) {
      res.updatedAnnotations.forEach((ann) => onSaveAnnotation(ann));
    }
    setReplaceHistory((prev) => [res.historyEntry!, ...prev].slice(0, 20));

    if (effectiveReplaceScope === 'conversation') {
      setViewVersion('working');
      if (effectiveReadingMode === 'beautified') setReadingMode('readable');
    } else if (effectiveReplaceScope === 'beautified') {
      setReadingMode('beautified');
    } else if (
      effectiveReplaceScope === 'notes' &&
      res.affectedIds.includes('__user_notes__')
    ) {
      setShowNotePanel(true);
    }

    setReplaceFeedback(
      formatReplaceFeedback(
        rx.replacedSingleMsg(res.replacementsCount),
        res.skippedSeparators,
        res.escapedTablePipes
      )
    );
  };

  const handleRequestReplaceAll = () => {
    if (!replaceAllPreview || replaceAllPreview.replaceableCount === 0) return;
    setReplaceConfirmOpen(true);
    setReplaceFeedback(null);
  };

  const handleConfirmReplaceAll = () => {
    if (!effectiveSearchQuery) return;
    const res = replaceAllMatchesInScope({
      record,
      annotations: messageAnnotations,
      scope: effectiveReplaceScope,
      findText: effectiveSearchQuery,
      replaceText,
      caseSensitive,
    });
    setReplaceConfirmOpen(false);
    if (res.replacementsCount === 0 || !res.historyEntry) {
      if (res.skippedSeparators > 0) {
        setReplaceFeedback(rx.skippedSepMsg(res.skippedSeparators));
      }
      return;
    }

    onUpdateRecord(res.updatedRecord);
    if (res.updatedAnnotations.length > 0 && onSaveAnnotation) {
      res.updatedAnnotations.forEach((ann) => onSaveAnnotation(ann));
    }
    setReplaceHistory((prev) => [res.historyEntry!, ...prev].slice(0, 20));

    if (effectiveReplaceScope === 'conversation') {
      setViewVersion('working');
      if (effectiveReadingMode === 'beautified') setReadingMode('readable');
    } else if (effectiveReplaceScope === 'beautified') {
      setReadingMode('beautified');
    } else if (
      effectiveReplaceScope === 'notes' &&
      res.affectedIds.includes('__user_notes__')
    ) {
      setShowNotePanel(true);
    }

    setReplaceFeedback(
      formatReplaceFeedback(
        rx.replacedAllMsg(res.replacementsCount, res.affectedIds.length),
        res.skippedSeparators,
        res.escapedTablePipes
      )
    );
  };

  const handleUndoLastReplace = () => {
    if (replaceHistory.length === 0) return;
    const [latest, ...rest] = replaceHistory;
    const { restoredRecord, annotationsToRestore } = restoreReplaceHistoryEntry(
      record,
      latest
    );
    onUpdateRecord(restoredRecord);
    if (annotationsToRestore.length > 0 && onSaveAnnotation) {
      annotationsToRestore.forEach((ann) => onSaveAnnotation(ann));
    }
    if (latest.scope === 'conversation') {
      setViewVersion(restoredRecord.editedMessages ? 'working' : 'original');
    } else if (latest.scope === 'beautified' && restoredRecord.beautifiedData) {
      setReadingMode('beautified');
    }
    setReplaceHistory(rest);
    setReplaceConfirmOpen(false);
    setReplaceFeedback(rx.undoneMsg);
  };

  const handleRestoreOriginalWorkingCopy = () => {
    if (!record.editedMessages) return;
    const snapshot: ReplaceHistoryEntry = {
      id: `rpl_restore_${Date.now()}`,
      timestamp: Date.now(),
      scope: 'conversation',
      findText: '[Working Copy]',
      replaceText: '[Original]',
      caseSensitive: false,
      replacementsCount: record.editedMessages.length,
      affectedIds: record.editedMessages.map((m) => m.id),
      hadEditedMessages: true,
      prevEditedMessages: record.editedMessages.map((m) => ({
        ...m,
        attachmentNames: m.attachmentNames ? [...m.attachmentNames] : undefined,
      })),
    };
    const nextRecord: ArchiveRecord = { ...record, updatedAt: Date.now() };
    delete nextRecord.editedMessages;
    onUpdateRecord(nextRecord);
    setReplaceHistory((prev) => [snapshot, ...prev].slice(0, 20));
    setViewVersion('original');
    setReplaceConfirmOpen(false);
    setReplaceFeedback(rx.restoredOriginalMsg);
  };

  const handleBeautifyDeterministic = () => {
    setBeautifyMenuOpen(false);
    setAiError(null);
    const platLabel = platformLabels[record.sourcePlatform ?? 'other'] || d.speakerAi;
    const nextBeautified = beautifyArchiveRecord(record, {
      sourceVersion:
        viewVersion === 'working' && record.editedMessages ? 'edited' : 'raw',
      userLabel: d.speakerUser,
      assistantLabel: platLabel,
      systemLabel: d.speakerSystem,
    });
    // Store beautified representation separately without mutating rawMessages,
    // editedMessages, raw_json, IDs, folders, tags, or permissions.
    onUpdateRecord({
      ...record,
      beautifiedData: nextBeautified,
    });
    setReadingMode('beautified');
    setBeautifyNotice(true);
    window.setTimeout(() => setBeautifyNotice(false), 3200);
  };

  const handleRunAiBeautification = async () => {
    setBeautifyMenuOpen(false);
    setAiError(null);
    const controller = new AbortController();
    aiAbortRef.current = controller;
    setAiRunning(true);
    setAiProgress({ current: 0, total: resolvedTranscript.turns.length });

    const platLabel = platformLabels[record.sourcePlatform ?? 'other'] || d.speakerAi;
    try {
      const result = await runAiAssistedBeautification({
        record,
        profile: effectiveSelectedAiProfile?.profile ?? null,
        sourceVersion:
          viewVersion === 'working' && record.editedMessages ? 'edited' : 'raw',
        userLabel: d.speakerUser,
        assistantLabel: platLabel,
        systemLabel: d.speakerSystem,
        language,
        signal: controller.signal,
        onProgress: (prog) => setAiProgress(prog),
      });
      if (!result.ok || !result.data) {
        setAiError(result.error ?? 'AI beautification failed.');
        return;
      }
      setAiPreviewData(result.data);
      setPreviewTab('proposed');
    } finally {
      aiAbortRef.current = null;
      setAiRunning(false);
      setAiProgress(null);
    }
  };

  const handleCancelAiBeautification = () => {
    aiAbortRef.current?.abort();
  };

  const handleAcceptAiPreview = () => {
    if (!aiPreviewData) return;
    onUpdateRecord({
      ...record,
      beautifiedData: aiPreviewData,
    });
    setAiPreviewData(null);
    setReadingMode('beautified');
    setBeautifyNotice(true);
    window.setTimeout(() => setBeautifyNotice(false), 3200);
  };

  const handleRejectAiPreview = () => {
    setAiPreviewData(null);
  };

  const handleClearBeautifiedView = () => {
    if (!record.beautifiedData) return;
    const next = { ...record };
    delete next.beautifiedData;
    onUpdateRecord(next);
    setReadingMode('readable');
    setShowSourceMaps(false);
  };

  const buddyAccess = record.buddyAccess ?? {
    allowWholeConversation: false,
    messagePermissions: {},
  };

  const isWholeAuthorisedForTarget = useMemo(() => {
    if (targetBuddyId === '__all__') {
      return Boolean(buddyAccess.allowWholeConversation);
    }
    if (
      buddyAccess.buddyWholePermissions &&
      Object.prototype.hasOwnProperty.call(
        buddyAccess.buddyWholePermissions,
        targetBuddyId
      )
    ) {
      return Boolean(buddyAccess.buddyWholePermissions[targetBuddyId]);
    }
    return Boolean(buddyAccess.allowWholeConversation);
  }, [buddyAccess, targetBuddyId]);

  const isMessageAuthorisedForTarget = (msgId: string): boolean => {
    if (targetBuddyId === '__all__') {
      return (
        Boolean(buddyAccess.allowWholeConversation) ||
        Boolean(buddyAccess.messagePermissions[msgId])
      );
    }
    const perBuddyMsgs = buddyAccess.buddyMessagePermissions?.[targetBuddyId];
    if (
      perBuddyMsgs &&
      Object.prototype.hasOwnProperty.call(perBuddyMsgs, msgId)
    ) {
      return Boolean(perBuddyMsgs[msgId]);
    }
    if (
      buddyAccess.buddyWholePermissions &&
      Object.prototype.hasOwnProperty.call(
        buddyAccess.buddyWholePermissions,
        targetBuddyId
      )
    ) {
      return Boolean(buddyAccess.buddyWholePermissions[targetBuddyId]);
    }
    return (
      Boolean(buddyAccess.allowWholeConversation) ||
      Boolean(buddyAccess.messagePermissions[msgId])
    );
  };

  const handleCopyTranscript = async () => {
    const platLabel = platformLabels[record.sourcePlatform ?? 'other'];
    const text =
      effectiveReadingMode === 'raw'
        ? [
            `${displayTitle} (${d.platformMeta(platLabel)})`,
            '----------------------------------------',
            ...displayMessages.map((msg, idx) => {
              const metaParts = [
                msg.speakerName || msg.role,
                `#${idx + 1}`,
                formatFullDateTime(msg.timestamp, language),
                msg.modelName,
              ].filter(Boolean);
              return `${metaParts.join(' · ')}\n\n${msg.content}`;
            }),
          ].join('\n\n---\n\n')
        : [
            `${displayTitle} (${d.platformMeta(platLabel)})`,
            '----------------------------------------',
            ...activeTurns.map((turn) => {
              const metaParts = [
                turn.speakerName,
                `#${turn.turnNumber}`,
                formatFullDateTime(turn.timestamp, language),
                turn.modelName,
              ].filter(Boolean);
              return `${metaParts.join(' · ')}\n\n${turn.content}`;
            }),
          ].join('\n\n---\n\n');

    const ok = await copyTextToClipboard(text);
    if (ok) {
      setCopiedNotice(true);
      window.setTimeout(() => setCopiedNotice(false), 2000);
    }
  };

  const handleCopySingleTurn = async (turnKey: string, content: string) => {
    const ok = await copyTextToClipboard(content);
    if (ok) {
      setCopyFailedTurnKey(null);
      setCopiedTurnKey(turnKey);
      window.setTimeout(() => {
        setCopiedTurnKey((prev) => (prev === turnKey ? null : prev));
      }, 1800);
    } else {
      setCopiedTurnKey(null);
      setCopyFailedTurnKey(turnKey);
      window.setTimeout(() => {
        setCopyFailedTurnKey((prev) => (prev === turnKey ? null : prev));
      }, 2400);
    }
  };

  const handleExportRecord = (fmt: 'txt' | 'json') => {
    setExportMenuOpen(false);
    const platLabel = platformLabels[record.sourcePlatform ?? 'other'];
    const isJson = fmt === 'json';
    const content = isJson
      ? formatArchiveRecordAsJson(record)
      : formatArchiveRecordAsTxt(record, {
          userLabel: d.speakerUser,
          assistantLabel: platLabel || d.speakerAi,
          systemLabel: d.speakerSystem,
          platformLabel: platLabel,
          notesHeading: d.personalNotesHeading,
          formatDate: (ts) => formatFullDateTime(ts, language),
        });
    const mimeType = isJson
      ? 'application/json;charset=utf-8'
      : 'text/plain;charset=utf-8';
    const blob = new Blob([content], { type: mimeType });
    const filename = sanitizeExportFilename(displayTitle, fmt);
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  };

  const toggleWholeConversationAccess = () => {
    const nextVal = !isWholeAuthorisedForTarget;
    if (targetBuddyId === '__all__') {
      onUpdateRecord({
        ...record,
        buddyAccess: {
          ...buddyAccess,
          allowWholeConversation: nextVal,
          buddyWholePermissions: undefined,
          ...(nextVal
            ? {}
            : {
                messagePermissions: {},
                buddyMessagePermissions: undefined,
              }),
        },
        ...(nextVal ? {} : { readPermissions: {} }),
        updatedAt: Date.now(),
      });
      return;
    }

    onUpdateRecord({
      ...record,
      buddyAccess: {
        ...buddyAccess,
        buddyWholePermissions: {
          ...(buddyAccess.buddyWholePermissions ?? {}),
          [targetBuddyId]: nextVal,
        },
      },
      updatedAt: Date.now(),
    });
  };

  const toggleSingleMessageAccess = (msgId: string) => {
    const current = isMessageAuthorisedForTarget(msgId);
    const nextVal = !current;
    if (targetBuddyId === '__all__') {
      const nextMsgPerms = {
        ...buddyAccess.messagePermissions,
        [msgId]: nextVal,
      };
      onUpdateRecord({
        ...record,
        buddyAccess: {
          ...buddyAccess,
          messagePermissions: nextMsgPerms,
        },
        readPermissions: nextMsgPerms,
        updatedAt: Date.now(),
      });
      return;
    }

    const existingPerBuddy = buddyAccess.buddyMessagePermissions ?? {};
    onUpdateRecord({
      ...record,
      buddyAccess: {
        ...buddyAccess,
        buddyMessagePermissions: {
          ...existingPerBuddy,
          [targetBuddyId]: {
            ...(existingPerBuddy[targetBuddyId] ?? {}),
            [msgId]: nextVal,
          },
        },
      },
      updatedAt: Date.now(),
    });
  };

  const toggleSelectMsg = (msgId: string) => {
    setSelectedMsgIds((prev) =>
      prev.includes(msgId) ? prev.filter((id) => id !== msgId) : [...prev, msgId]
    );
  };

  const handleSelectAll = () => {
    setSelectedMsgIds(displayMessages.map((m) => m.id));
  };

  const handleDeselectAll = () => {
    setSelectedMsgIds([]);
    setConfirmDeleteMessages(false);
  };

  const handleCancelSelection = () => {
    setSelectionMode(false);
    setSelectedMsgIds([]);
    setConfirmDeleteMessages(false);
  };

  const handleDeleteSelectedMessages = () => {
    if (selectedMsgIds.length === 0) return;
    const baseWorking = record.editedMessages ?? record.rawMessages;
    const nextWorking = baseWorking.filter((m) => !selectedMsgIds.includes(m.id));
    const nextPermissions = { ...buddyAccess.messagePermissions };
    selectedMsgIds.forEach((id) => {
      delete nextPermissions[id];
    });

    onUpdateRecord({
      ...record,
      editedMessages: nextWorking,
      buddyAccess: {
        ...buddyAccess,
        messagePermissions: nextPermissions,
      },
      updatedAt: Date.now(),
    });

    setViewVersion('working');
    setSelectedMsgIds([]);
    setConfirmDeleteMessages(false);
    setSelectionMode(false);
  };

  const handleBatchAuthorizeSelected = (allow: boolean) => {
    if (targetBuddyId === '__all__') {
      const nextPermissions = { ...buddyAccess.messagePermissions };
      selectedMsgIds.forEach((id) => {
        nextPermissions[id] = allow;
      });
      onUpdateRecord({
        ...record,
        buddyAccess: {
          ...buddyAccess,
          messagePermissions: nextPermissions,
        },
        readPermissions: nextPermissions,
        updatedAt: Date.now(),
      });
      return;
    }

    const existingPerBuddy = buddyAccess.buddyMessagePermissions ?? {};
    const targetMap = { ...(existingPerBuddy[targetBuddyId] ?? {}) };
    selectedMsgIds.forEach((id) => {
      targetMap[id] = allow;
    });
    onUpdateRecord({
      ...record,
      buddyAccess: {
        ...buddyAccess,
        buddyMessagePermissions: {
          ...existingPerBuddy,
          [targetBuddyId]: targetMap,
        },
      },
      updatedAt: Date.now(),
    });
  };

  const authorisedMessageCount = displayMessages.filter((m) =>
    isMessageAuthorisedForTarget(m.id)
  ).length;
  // Touch unused helper imports only if needed via effective check
  void isArchiveWholeAuthorisedForBuddy;
  void isArchiveMessageAuthorisedForBuddy;
  void DEFAULT_BUDDY_ID;

  return (
    <div className="max-w-4xl mx-auto space-y-5 min-w-0">
      {/* Persistent Horizontal Action + Search & Replace Toolbar (all viewports) */}
      <div
        role="toolbar"
        aria-label={d.toolbarAria}
        className="sticky top-0 z-20 rounded-xl bg-white/95 dark:bg-[#232421]/95 backdrop-blur-xs border border-[#1E1F1C]/12 dark:border-white/12 px-2.5 sm:px-3 py-2 shadow-xs space-y-2 max-w-full"
      >
        <div className="flex flex-wrap items-center justify-between gap-1.5 sm:gap-2 max-w-full">
        <div className="flex flex-wrap items-center gap-0.5 sm:gap-1 min-w-0 max-w-full">
          <button
            type="button"
            onClick={onEnterEditMode}
            className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#EFECE5] dark:hover:bg-white/10 transition-colors cursor-pointer"
          >
            <Pencil className="w-3.5 h-3.5 text-[#2F5E4E] dark:text-[#6BAF96]" />
            <span>{d.edit}</span>
          </button>

          <button
            type="button"
            onClick={() => void handleCopyTranscript()}
            className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#EFECE5] dark:hover:bg-white/10 transition-colors cursor-pointer"
          >
            {copiedNotice ? (
              <Check className="w-3.5 h-3.5 text-[#2F5E4E] dark:text-[#6BAF96]" />
            ) : (
              <Copy className="w-3.5 h-3.5 text-[#5D5B55] dark:text-[#A8A49B]" />
            )}
            <span>{copiedNotice ? d.copied : d.copy}</span>
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => setExportMenuOpen((prev) => !prev)}
              aria-expanded={exportMenuOpen}
              className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#EFECE5] dark:hover:bg-white/10 transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-[#5D5B55] dark:text-[#A8A49B]" />
              <span>{language === 'zh-TW' ? '匯出' : language === 'zh-CN' ? '导出' : language === 'ja' ? '書き出し' : language === 'ko' ? '내보내기' : 'Export'}</span>
              <ChevronDown className="w-3 h-3 text-[#6E6C66]" />
            </button>
            {exportMenuOpen && (
              <div className="absolute left-0 top-full mt-1 z-30 w-44 rounded-lg bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/15 shadow-lg py-1 text-xs">
                <button
                  type="button"
                  onClick={() => handleExportRecord('txt')}
                  className="w-full text-left px-3 py-1.5 text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#EFECE5] dark:hover:bg-white/10 cursor-pointer flex items-center justify-between gap-2"
                >
                  <span>{language === 'zh-TW' ? '可讀文字檔' : language === 'zh-CN' ? '可读文本' : language === 'ja' ? 'テキスト形式' : language === 'ko' ? '텍스트 문서' : 'Readable Text'}</span>
                  <span className="text-[10px] font-mono text-[#6E6C66] dark:text-[#9D9A93]">.txt</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleExportRecord('json')}
                  className="w-full text-left px-3 py-1.5 text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#EFECE5] dark:hover:bg-white/10 cursor-pointer flex items-center justify-between gap-2"
                >
                  <span>{language === 'zh-TW' ? '結構化資料' : language === 'zh-CN' ? '结构化数据' : language === 'ja' ? '構造化 JSON' : language === 'ko' ? '구조화 JSON' : 'Structured JSON'}</span>
                  <span className="text-[10px] font-mono text-[#6E6C66] dark:text-[#9D9A93]">.json</span>
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() =>
              onUpdateRecord({
                ...record,
                isArchived: !record.isArchived,
                archivedAt: !record.isArchived ? Date.now() : undefined,
                updatedAt: Date.now(),
              })
            }
            className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#EFECE5] dark:hover:bg-white/10 transition-colors cursor-pointer"
          >
            {record.isArchived ? (
              <ArchiveRestore className="w-3.5 h-3.5 text-[#2F5E4E] dark:text-[#6BAF96]" />
            ) : (
              <Archive className="w-3.5 h-3.5 text-[#5D5B55] dark:text-[#A8A49B]" />
            )}
            <span>{record.isArchived ? d.unarchive : d.archive}</span>
          </button>

          <button
            type="button"
            onClick={() => setConfirmDeleteRecord((prev) => !prev)}
            className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-red-500/10 hover:text-red-700 dark:hover:text-red-400 transition-colors cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>{d.delete}</span>
          </button>

          <div className="h-4 w-px bg-[#1E1F1C]/12 dark:bg-white/15 mx-1 hidden sm:block" />

          <button
            type="button"
            onClick={() => setShowNotePanel((prev) => !prev)}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
              showNotePanel
                ? 'bg-[#EBF2EF] dark:bg-[#2F5E4E]/30 text-[#2F5E4E] dark:text-[#88C7B0]'
                : 'text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#EFECE5] dark:hover:bg-white/10'
            }`}
          >
            <StickyNote className="w-3.5 h-3.5" />
            <span>{d.addNote}</span>
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => setBeautifyMenuOpen((prev) => !prev)}
              aria-expanded={beautifyMenuOpen}
              disabled={aiRunning}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer disabled:opacity-55 ${
                record.beautifiedData && effectiveReadingMode === 'beautified'
                  ? 'bg-[#EBF2EF] dark:bg-[#22352E] border-[#2F5E4E]/35 text-[#2F5E4E] dark:text-[#88C7B0]'
                  : 'bg-[#FAF9F5] dark:bg-[#1C1D1B] border-[#2F5E4E]/30 dark:border-[#6BAF96]/35 text-[#2F5E4E] dark:text-[#78C4A8] hover:bg-[#EBF2EF] dark:hover:bg-[#22352E]/60'
              }`}
            >
              <Wand2 className="w-3.5 h-3.5 shrink-0" />
              <span>{record.beautifiedData ? rx.rebeautifyBtn : rx.beautifyBtn}</span>
              <ChevronDown className="w-3 h-3 opacity-75 shrink-0" />
            </button>

            {beautifyMenuOpen && (
              <div className="absolute left-0 top-full mt-1.5 z-40 w-[min(92vw,340px)] rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/15 dark:border-white/15 shadow-xl p-3 space-y-2.5 text-xs">
                <button
                  type="button"
                  onClick={handleBeautifyDeterministic}
                  className="w-full text-left rounded-lg border border-[#2F5E4E]/25 bg-[#EBF2EF]/60 dark:bg-[#1E2E28] hover:bg-[#EBF2EF] dark:hover:bg-[#243830] p-2.5 transition-colors cursor-pointer space-y-1"
                >
                  <div className="flex items-center gap-1.5 font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                    <Wand2 className="w-3.5 h-3.5 text-[#2F5E4E] dark:text-[#78C4A8] shrink-0" />
                    <span>{rx.modeDeterministicTitle}</span>
                  </div>
                  <p className="text-[11px] leading-relaxed text-[#4F4D47] dark:text-[#B5B1A8]">
                    {rx.modeDeterministicDesc}
                  </p>
                </button>

                <div className="rounded-lg border border-[#1E1F1C]/12 dark:border-white/12 bg-[#FAF9F5] dark:bg-[#181917] p-2.5 space-y-2">
                  <div className="flex items-center gap-1.5 font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                    <Sparkles className="w-3.5 h-3.5 text-[#8C6D3F] dark:text-[#E4B865] shrink-0" />
                    <span>{rx.modeAiTitle}</span>
                  </div>
                  <p className="text-[11px] leading-relaxed text-[#5D5B55] dark:text-[#A8A49B]">
                    {rx.modeAiDesc}
                  </p>

                  {!aiAllowedRuntime ? (
                    <div className="rounded-md bg-[#EFECE5] dark:bg-[#232421] px-2.5 py-2 text-[11px] text-[#5D5B55] dark:text-[#B5B1A8]">
                      {rx.antiAiBlocked}
                    </div>
                  ) : eligibleAiProfiles.length === 0 ? (
                    <div className="rounded-md bg-[#FAF4E8] dark:bg-[#2B251B] border border-[#C9A66B]/30 px-2.5 py-2 text-[11px] text-[#664A1E] dark:text-[#E8CC95] leading-relaxed">
                      {rx.noAiConfigured}
                    </div>
                  ) : (
                    <div className="space-y-2 pt-0.5">
                      <label className="block space-y-1">
                        <span className="text-[10.5px] font-medium text-[#6E6C66] dark:text-[#9D9A93]">
                          {rx.selectModelLabel}
                        </span>
                        <select
                          value={effectiveSelectedAiProfile?.profile.id ?? ''}
                          onChange={(e) => setSelectedAiProfileId(e.target.value)}
                          className="w-full rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/15 px-2 py-1.5 text-[11.5px] text-[#1E1F1C] dark:text-[#ECEAE4] focus:outline-none focus:border-[#2F5E4E] cursor-pointer"
                        >
                          {eligibleAiProfiles.map((item) => (
                            <option key={item.profile.id} value={item.profile.id}>
                              [{item.isLocalModel ? rx.localModelBadge : rx.externalModelBadge}] {item.profile.displayName} — {item.profile.modelIdentifier}
                            </option>
                          ))}
                        </select>
                      </label>
                      <button
                        type="button"
                        onClick={() => void handleRunAiBeautification()}
                        className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md bg-[#2F5E4E] text-white text-[11.5px] font-medium hover:bg-[#264D40] transition-colors cursor-pointer"
                      >
                        <Sparkles className="w-3.5 h-3.5 shrink-0" />
                        <span>{rx.runAiBtn}</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setSummaryNotice((prev) => !prev)}
            className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md text-[#6E6C66] dark:text-[#9D9A93] hover:bg-[#EFECE5] dark:hover:bg-white/10 transition-colors cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{d.summaryReserved}</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              if (selectionMode) {
                handleCancelSelection();
              } else {
                setSelectionMode(true);
                setSelectedMsgIds([]);
              }
            }}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
              selectionMode
                ? 'bg-[#2F5E4E] text-white border-[#2F5E4E]'
                : 'bg-[#FAF9F5] dark:bg-[#1C1D1B] border-[#1E1F1C]/12 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#EFECE5] dark:hover:bg-white/10'
            }`}
          >
            <CheckSquare className="w-3.5 h-3.5" />
            <span>{selectionMode ? d.exitSelection : d.selectMessages}</span>
          </button>

          <button
            type="button"
            onClick={() =>
              onUpdateRecord({
                ...record,
                isStarred: !record.isStarred,
                updatedAt: Date.now(),
              })
            }
            className={`flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium border transition-colors cursor-pointer ${
              record.isStarred
                ? 'bg-[#FAF5E8] dark:bg-[#332D1E] border-[#D8CCA8] dark:border-[#786538] text-[#7A5B26] dark:text-[#E8CC88]'
                : 'bg-white dark:bg-[#232421] border-[#1E1F1C]/12 dark:border-white/15 text-[#4F4D47] dark:text-[#C2BEB5]'
            }`}
          >
            <Star
              className={`w-3.5 h-3.5 ${
                record.isStarred ? 'fill-[#B68A45] text-[#B68A45]' : ''
              }`}
            />
            <span>{record.isStarred ? d.starred : d.star}</span>
          </button>
        </div>
        </div>

        {/* Integrated Persistent Search Row */}
        <div className="flex flex-wrap items-center gap-1.5 pt-1.5 border-t border-[#1E1F1C]/8 dark:border-white/10 min-w-0 max-w-full">
          <div className="flex items-center gap-1.5 flex-1 min-w-[140px] rounded-md bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/12 px-2 py-1">
            <Search className="w-3.5 h-3.5 text-[#6E6C66] dark:text-[#9D9A93] shrink-0" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setReplaceConfirmOpen(false);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleStepMatch(e.shiftKey ? 'prev' : 'next');
                } else if (e.key === 'Escape') {
                  if (replaceConfirmOpen) {
                    setReplaceConfirmOpen(false);
                  } else if (searchQuery) {
                    setSearchQuery('');
                  } else if (replaceOpen) {
                    setReplaceOpen(false);
                  }
                }
              }}
              placeholder={rx.searchPlaceholder}
              aria-label={rx.searchAria}
              data-testid="archive-search-input"
              className="w-full min-w-0 bg-transparent text-xs text-[#1E1F1C] dark:text-[#ECEAE4] placeholder:text-[#8C8981] dark:placeholder:text-[#7D7A73] focus:outline-none"
            />
            {effectiveSearchQuery && (
              <span
                data-testid="archive-search-counter"
                className={`px-1.5 py-0.5 rounded text-[10.5px] font-tabular font-medium whitespace-nowrap shrink-0 ${
                  domMatchCount > 0
                    ? 'bg-amber-200/80 dark:bg-amber-500/25 text-[#1E1F1C] dark:text-amber-200'
                    : 'bg-[#EFECE5] dark:bg-[#232421] text-[#6E6C66] dark:text-[#9D9A93]'
                }`}
              >
                {domMatchCount > 0
                  ? `${activeMatchIndex + 1} / ${domMatchCount}`
                  : rx.noMatches}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0 flex-wrap">
            <button
              type="button"
              onClick={() => {
                setCaseSensitive((prev) => !prev);
                setReplaceConfirmOpen(false);
              }}
              aria-pressed={caseSensitive}
              aria-label={rx.caseSensitiveTitle}
              title={rx.caseSensitiveTitle}
              data-testid="archive-search-case-toggle"
              className={`px-2 py-1 rounded-md border text-[11px] font-mono font-semibold transition-colors cursor-pointer ${
                caseSensitive
                  ? 'bg-[#2F5E4E] text-white border-[#2F5E4E]'
                  : 'bg-white dark:bg-[#1C1D1B] border-[#1E1F1C]/12 dark:border-white/15 text-[#4F4D47] dark:text-[#C2BEB5] hover:bg-[#EFECE5] dark:hover:bg-white/10'
              }`}
            >
              {rx.caseSensitiveLabel}
            </button>
            <button
              type="button"
              disabled={domMatchCount <= 0}
              onClick={() => handleStepMatch('prev')}
              aria-label={rx.prevMatch}
              title={rx.prevMatch}
              className="p-1 rounded-md border border-[#1E1F1C]/12 dark:border-white/12 bg-white dark:bg-[#1C1D1B] text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#EFECE5] dark:hover:bg-white/10 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
            >
              <ChevronUp className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={domMatchCount <= 0}
              onClick={() => handleStepMatch('next')}
              aria-label={rx.nextMatch}
              title={rx.nextMatch}
              className="p-1 rounded-md border border-[#1E1F1C]/12 dark:border-white/12 bg-white dark:bg-[#1C1D1B] text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#EFECE5] dark:hover:bg-white/10 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
            >
              <ChevronDown className="w-3.5 h-3.5" />
            </button>
            {searchQuery && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setReplaceConfirmOpen(false);
                }}
                aria-label={rx.clearSearch}
                title={rx.clearSearch}
                className="p-1 rounded-md border border-[#1E1F1C]/12 dark:border-white/12 bg-white dark:bg-[#1C1D1B] text-[#5D5B55] dark:text-[#A8A49B] hover:text-[#1E1F1C] dark:hover:text-white hover:bg-[#EFECE5] dark:hover:bg-white/10 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={handleToggleReplacePanel}
              aria-expanded={replaceOpen}
              title={rx.replaceToggleTitle}
              data-testid="archive-replace-toggle"
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11.5px] font-medium transition-colors cursor-pointer ${
                replaceOpen
                  ? 'bg-[#2F5E4E] text-white border-[#2F5E4E]'
                  : 'bg-white dark:bg-[#1C1D1B] border-[#1E1F1C]/12 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#EFECE5] dark:hover:bg-white/10'
              }`}
            >
              <Replace className="w-3.5 h-3.5 shrink-0" />
              <span>{rx.replaceToggle}</span>
            </button>
            {replaceHistory.length > 0 && !replaceOpen && (
              <button
                type="button"
                onClick={handleUndoLastReplace}
                title={rx.undoBtn}
                data-testid="archive-replace-undo-quick"
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-[#8C6D3F]/35 bg-[#FAF4E8] dark:bg-[#2B251B] text-[#6E4F1D] dark:text-[#E8CC95] text-[11px] font-medium hover:bg-[#F3E8D1] dark:hover:bg-[#383022] cursor-pointer"
              >
                <Undo2 className="w-3 h-3 shrink-0" />
                <span>{rx.undoCountLabel(replaceHistory.length)}</span>
              </button>
            )}
          </div>
        </div>

        {/* Expandable Compact Find & Replace Panel */}
        {replaceOpen && (
          <div
            data-testid="archive-replace-panel"
            className="rounded-lg bg-[#FAF9F5] dark:bg-[#181917] border border-[#1E1F1C]/12 dark:border-white/12 p-2.5 space-y-2 max-h-[45dvh] overflow-y-auto min-w-0 max-w-full"
          >
            {/* Row 1: Replace input + actions */}
            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
              <div className="flex items-center gap-1.5 flex-1 min-w-[150px] rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/15 px-2 py-1">
                <Replace className="w-3.5 h-3.5 text-[#6E6C66] dark:text-[#9D9A93] shrink-0" />
                <input
                  type="text"
                  value={replaceText}
                  onChange={(e) => {
                    setReplaceText(e.target.value);
                    setReplaceConfirmOpen(false);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleReplaceSingle();
                    } else if (e.key === 'Escape') {
                      if (replaceConfirmOpen) {
                        setReplaceConfirmOpen(false);
                      } else {
                        setReplaceOpen(false);
                      }
                    }
                  }}
                  placeholder={rx.replacePlaceholder}
                  aria-label={rx.replaceAria}
                  data-testid="archive-replace-input"
                  className="w-full min-w-0 bg-transparent text-xs text-[#1E1F1C] dark:text-[#ECEAE4] placeholder:text-[#8C8981] dark:placeholder:text-[#7D7A73] focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center gap-1 shrink-0">
                <button
                  type="button"
                  disabled={!effectiveSearchQuery || replaceScopeMatches.length === 0}
                  onClick={handleReplaceSingle}
                  data-testid="archive-replace-one-btn"
                  className="px-2.5 py-1 rounded-md bg-[#2F5E4E] text-white text-[11.5px] font-medium hover:bg-[#264D40] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                >
                  {rx.replaceBtn}
                </button>
                <button
                  type="button"
                  disabled={!replaceAllPreview || replaceAllPreview.replaceableCount === 0}
                  onClick={handleRequestReplaceAll}
                  data-testid="archive-replace-all-btn"
                  className="px-2.5 py-1 rounded-md border border-[#2F5E4E]/40 bg-white dark:bg-[#232421] text-[#2F5E4E] dark:text-[#88C7B0] text-[11.5px] font-medium hover:bg-[#EBF2EF] dark:hover:bg-[#22352E] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                >
                  {rx.replaceAllBtn}
                </button>
                <button
                  type="button"
                  disabled={replaceHistory.length === 0}
                  onClick={handleUndoLastReplace}
                  data-testid="archive-replace-undo-btn"
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-[#1E1F1C]/12 dark:border-white/15 bg-white dark:bg-[#232421] text-[#4F4D47] dark:text-[#C2BEB5] text-[11px] font-medium hover:bg-[#EFECE5] dark:hover:bg-white/10 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                >
                  <Undo2 className="w-3 h-3 shrink-0" />
                  <span>{replaceHistory.length > 0 ? rx.undoCountLabel(replaceHistory.length) : rx.undoBtn}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowReplaceHistory((prev) => !prev)}
                  aria-expanded={showReplaceHistory}
                  title={rx.historyBtn}
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-medium cursor-pointer ${
                    showReplaceHistory
                      ? 'bg-[#EFECE5] dark:bg-white/15 border-[#1E1F1C]/20 dark:border-white/25 text-[#1E1F1C] dark:text-white'
                      : 'bg-white dark:bg-[#232421] border-[#1E1F1C]/12 dark:border-white/15 text-[#5D5B55] dark:text-[#A8A49B] hover:bg-[#EFECE5] dark:hover:bg-white/10'
                  }`}
                >
                  <History className="w-3 h-3 shrink-0" />
                  <span className="hidden sm:inline">{rx.historyBtn}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setReplaceOpen(false);
                    setReplaceConfirmOpen(false);
                  }}
                  aria-label={rx.closeReplace}
                  title={rx.closeReplace}
                  className="p-1 rounded-md border border-[#1E1F1C]/12 dark:border-white/12 bg-white dark:bg-[#232421] text-[#5D5B55] dark:text-[#A8A49B] hover:text-[#1E1F1C] dark:hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Row 2: Scope Selector & Data-Protection Notice */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                <span className="text-[#6E6C66] dark:text-[#9D9A93] font-medium shrink-0">
                  {rx.scopeLabel}:
                </span>
                <div className="flex flex-wrap items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setReplaceScope('conversation');
                      setReplaceConfirmOpen(false);
                    }}
                    data-testid="archive-replace-scope-conversation"
                    className={`px-2 py-0.5 rounded border font-medium transition-colors cursor-pointer ${
                      effectiveReplaceScope === 'conversation'
                        ? 'bg-[#2F5E4E] text-white border-[#2F5E4E]'
                        : 'bg-white dark:bg-[#232421] border-[#1E1F1C]/12 dark:border-white/15 text-[#4F4D47] dark:text-[#C2BEB5]'
                    }`}
                  >
                    {rx.scopeConversation}
                  </button>
                  <button
                    type="button"
                    disabled={!record.beautifiedData}
                    title={!record.beautifiedData ? rx.beautifiedRequiredHint : undefined}
                    onClick={() => {
                      setReplaceScope('beautified');
                      setReplaceConfirmOpen(false);
                    }}
                    data-testid="archive-replace-scope-beautified"
                    className={`px-2 py-0.5 rounded border font-medium transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                      effectiveReplaceScope === 'beautified'
                        ? 'bg-[#2F5E4E] text-white border-[#2F5E4E]'
                        : 'bg-white dark:bg-[#232421] border-[#1E1F1C]/12 dark:border-white/15 text-[#4F4D47] dark:text-[#C2BEB5]'
                    }`}
                  >
                    {rx.scopeBeautified}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setReplaceScope('notes');
                      setReplaceConfirmOpen(false);
                    }}
                    data-testid="archive-replace-scope-notes"
                    className={`px-2 py-0.5 rounded border font-medium transition-colors cursor-pointer ${
                      effectiveReplaceScope === 'notes'
                        ? 'bg-[#2F5E4E] text-white border-[#2F5E4E]'
                        : 'bg-white dark:bg-[#232421] border-[#1E1F1C]/12 dark:border-white/15 text-[#4F4D47] dark:text-[#C2BEB5]'
                    }`}
                  >
                    {rx.scopeNotes}
                  </button>
                </div>
                {effectiveSearchQuery && (
                  <span className="font-tabular text-[#5D5B55] dark:text-[#A8A49B]">
                    {rx.matchesInScope(replaceScopeMatches.length)}
                  </span>
                )}
              </div>

              {effectiveReplaceScope === 'conversation' && record.editedMessages && (
                <button
                  type="button"
                  onClick={handleRestoreOriginalWorkingCopy}
                  data-testid="archive-restore-original-btn"
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[#1E1F1C]/15 dark:border-white/15 bg-white dark:bg-[#232421] text-[#5D5B55] dark:text-[#B5B1A8] hover:text-[#1E1F1C] dark:hover:text-white cursor-pointer shrink-0"
                >
                  <RotateCcw className="w-3 h-3 shrink-0" />
                  <span>{rx.restoreOriginalBtn}</span>
                </button>
              )}
            </div>

            <p className="text-[11px] leading-relaxed text-[#5D5B55] dark:text-[#A8A49B] wrap-anywhere">
              {effectiveReplaceScope === 'conversation'
                ? rx.scopeNoticeConversation
                : effectiveReplaceScope === 'beautified'
                  ? rx.scopeNoticeBeautified
                  : replaceScopeItems.length === 0
                    ? rx.noNotesTargetMsg
                    : rx.scopeNoticeNotes}
            </p>

            {/* Feedback Banner */}
            {replaceFeedback && (
              <div
                data-testid="archive-replace-feedback"
                className="rounded-md bg-[#EBF2EF] dark:bg-[#1E2E28] border border-[#2F5E4E]/25 px-2.5 py-1.5 text-[11px] text-[#22463A] dark:text-[#9ED4BF] flex items-center justify-between gap-2"
              >
                <span className="min-w-0 flex-1 wrap-anywhere">{replaceFeedback}</span>
                <button
                  type="button"
                  onClick={() => setReplaceFeedback(null)}
                  className="shrink-0 opacity-75 hover:opacity-100 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            )}

            {/* Inline Replace All Preview & Confirmation (No window.confirm) */}
            {replaceConfirmOpen && replaceAllPreview && (
              <div
                data-testid="archive-replace-confirm"
                className="rounded-md bg-[#FAF4E8] dark:bg-[#2B251B] border border-[#C9A66B]/45 px-3 py-2.5 space-y-2 text-[11.5px]"
              >
                <div className="space-y-0.5">
                  <p className="font-semibold text-[#5C4115] dark:text-[#F0D59E] font-tabular wrap-anywhere">
                    {rx.confirmReplaceTitle(
                      replaceAllPreview.replaceableCount,
                      replaceAllPreview.affectedIds.length
                    )}
                  </p>
                  <p className="text-[11px] text-[#6E5225] dark:text-[#DEC38C] wrap-anywhere">
                    {rx.confirmReplaceDesc}
                  </p>
                </div>

                {replaceAllPreview.safety.warnings.length > 0 && (
                  <ul className="space-y-1 text-[11px] text-[#7A3E12] dark:text-[#F5B787] bg-white/60 dark:bg-[#1E1A13] rounded px-2 py-1.5 border border-[#C9A66B]/30">
                    {replaceAllPreview.safety.warnings.map((w, idx) => (
                      <li key={idx} className="flex items-start gap-1.5 wrap-anywhere">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <span>{w}</span>
                      </li>
                    ))}
                  </ul>
                )}

                {replaceAllPreview.sampleSnippets.length > 0 && (
                  <div className="space-y-1">
                    <p className="text-[10.5px] font-medium text-[#6E5225] dark:text-[#DEC38C]">
                      {rx.samplePreviewTitle}
                    </p>
                    <div className="space-y-1 max-h-28 overflow-y-auto">
                      {replaceAllPreview.sampleSnippets.map((snip, i) => (
                        <div
                          key={`${snip.targetId}_${i}`}
                          className="rounded bg-white/75 dark:bg-[#1A1A18] border border-[#1E1F1C]/10 dark:border-white/10 px-2 py-1 font-mono text-[10.5px] space-y-0.5"
                        >
                          <div className="text-[#8C3B2B] dark:text-[#F09A8C] line-through break-all">
                            {snip.before}
                          </div>
                          <div className="text-[#22543D] dark:text-[#86D1B1] break-all">
                            {snip.after}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-end gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => setReplaceConfirmOpen(false)}
                    className="px-2.5 py-1 rounded bg-white dark:bg-[#232421] border border-[#1E1F1C]/15 dark:border-white/15 text-[#4F4D47] dark:text-[#C2BEB5] text-[11px] font-medium cursor-pointer"
                  >
                    {rx.cancelReplaceBtn}
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmReplaceAll}
                    data-testid="archive-replace-confirm-btn"
                    className="px-3 py-1 rounded bg-[#2F5E4E] text-white text-[11px] font-medium hover:bg-[#264D40] cursor-pointer"
                  >
                    {rx.confirmReplaceBtn}
                  </button>
                </div>
              </div>
            )}

            {/* Collapsible Lightweight Replace History */}
            {showReplaceHistory && (
              <div className="rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 px-2.5 py-2 space-y-1.5 text-[11px]">
                <div className="font-semibold text-[#4F4D47] dark:text-[#C2BEB5]">
                  {rx.historyBtn}
                </div>
                {replaceHistory.length === 0 ? (
                  <p className="text-[#6E6C66] dark:text-[#9D9A93]">{rx.historyEmpty}</p>
                ) : (
                  <ul className="space-y-1 max-h-28 overflow-y-auto">
                    {replaceHistory.map((entry, idx) => (
                      <li
                        key={entry.id}
                        className="flex flex-wrap items-center justify-between gap-2 border-b last:border-b-0 border-[#1E1F1C]/8 dark:border-white/8 pb-1 last:pb-0"
                      >
                        <span className="min-w-0 flex-1 wrap-anywhere text-[#2C2D2A] dark:text-[#DDD9D0]">
                          <code className="px-1 rounded bg-[#EFECE5] dark:bg-[#171816] text-[10.5px]">
                            {entry.findText}
                          </code>
                          {' → '}
                          <code className="px-1 rounded bg-[#EBF2EF] dark:bg-[#1E2E28] text-[10.5px]">
                            {entry.replaceText || '∅'}
                          </code>
                          <span className="ml-1.5 text-[#6E6C66] dark:text-[#9D9A93] font-tabular">
                            ×{entry.replacementsCount} · {entry.affectedIds.length} id ·{' '}
                            {entry.scope === 'conversation'
                              ? rx.scopeConversation
                              : entry.scope === 'beautified'
                                ? rx.scopeBeautified
                                : rx.scopeNotes}
                          </span>
                        </span>
                        {idx === 0 && (
                          <button
                            type="button"
                            onClick={handleUndoLastReplace}
                            className="text-[#2F5E4E] dark:text-[#78C4A8] font-medium hover:underline cursor-pointer shrink-0"
                          >
                            {rx.undoBtn}
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Reserved Summary Feature Notice */}
      {summaryNotice && (
        <div className="rounded-lg bg-[#EFECE5] dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/12 px-4 py-2.5 text-xs text-[#4F4D47] dark:text-[#C2BEB5] flex items-center justify-between gap-2">
          <span className="min-w-0 flex-1 wrap-anywhere">{d.summaryNoticeText}</span>
          <button
            type="button"
            onClick={() => setSummaryNotice(false)}
            className="text-[#2F5E4E] dark:text-[#6BAF96] font-medium shrink-0 cursor-pointer"
          >
            {d.close}
          </button>
        </div>
      )}

      {/* Beautify Confirmation Notice */}
      {beautifyNotice && (
        <div className="rounded-lg bg-[#EBF2EF] dark:bg-[#22352E] border border-[#2F5E4E]/30 px-4 py-2.5 text-xs text-[#2F5E4E] dark:text-[#9ED4BF] flex items-center justify-between gap-2">
          <span className="min-w-0 flex-1 wrap-anywhere">{rx.beautifyDoneNotice}</span>
          <button
            type="button"
            onClick={() => setBeautifyNotice(false)}
            className="font-medium shrink-0 cursor-pointer"
          >
            {d.close}
          </button>
        </div>
      )}

      {/* AI-Assisted Beautification Progress Banner */}
      {aiRunning && (
        <div className="rounded-lg bg-[#EBF2EF] dark:bg-[#1E2E28] border border-[#2F5E4E]/30 px-4 py-2.5 text-xs text-[#22463A] dark:text-[#A9D7C5] flex flex-wrap items-center justify-between gap-2">
          <span className="flex items-center gap-2 min-w-0 flex-1 font-tabular">
            <Sparkles className="w-3.5 h-3.5 animate-pulse shrink-0" />
            <span className="wrap-anywhere">
              {rx.aiRunningText(
                aiProgress?.current ?? 0,
                aiProgress?.total ?? resolvedTranscript.turns.length
              )}
            </span>
          </span>
          <button
            type="button"
            onClick={handleCancelAiBeautification}
            className="px-2.5 py-1 rounded bg-white/85 dark:bg-[#171816] border border-current/25 text-[11px] font-medium cursor-pointer shrink-0"
          >
            {rx.cancelBtn}
          </button>
        </div>
      )}

      {/* AI-Assisted Beautification Error Banner */}
      {aiError && (
        <div className="rounded-lg bg-red-50 dark:bg-red-950/45 border border-red-200 dark:border-red-900 px-4 py-2.5 text-xs text-red-900 dark:text-red-200 flex items-start justify-between gap-2">
          <div className="flex items-start gap-2 min-w-0 flex-1">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="wrap-anywhere leading-relaxed">{aiError}</span>
          </div>
          <button
            type="button"
            onClick={() => setAiError(null)}
            className="font-medium shrink-0 cursor-pointer"
          >
            {d.close}
          </button>
        </div>
      )}

      {/* Delete Whole Record Confirmation */}
      {confirmDeleteRecord && (
        <div className="rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 px-4 py-3 text-xs text-red-900 dark:text-red-200 flex flex-wrap items-center justify-between gap-3">
          <span className="min-w-0 flex-1 wrap-anywhere">{d.confirmDeleteRecordText}</span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onDeleteRecord(record.id)}
              className="px-3 py-1.5 rounded bg-red-700 text-white hover:bg-red-800 cursor-pointer"
            >
              {d.confirmDeleteRecordBtn}
            </button>
            <button
              type="button"
              onClick={() => setConfirmDeleteRecord(false)}
              className="px-3 py-1.5 rounded bg-white dark:bg-[#272926] border border-red-200 dark:border-red-800 cursor-pointer"
            >
              {t.chat.cancel}
            </button>
          </div>
        </div>
      )}

      {/* Unified External Import Information & Selective Buddy Access Card */}
      <div className="rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-4 sm:p-5 space-y-4 min-w-0">
        {/* Top Metadata + Title */}
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#6E6C66] dark:text-[#9D9A93] mb-2 font-tabular">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0">
              <span>{d.platformMeta(platformLabels[record.sourcePlatform ?? 'other'])}</span>
              <span aria-hidden="true">·</span>
              <span>{d.formatMeta(resolvedTranscript.detectedFormat.toUpperCase())}</span>
              <span aria-hidden="true">·</span>
              <span className="wrap-anywhere">
                {d.importedDateMeta(
                  formatFullDateTime(record.importedAt ?? record.createdAt, language)
                )}
              </span>
              {record.sourceProject &&
                (record.sourceProject.sourceProjectName ||
                  record.sourceProject.sourceProjectId) && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="wrap-anywhere">
                      {d.sourceProjectMeta(
                        record.sourceProject.sourceProjectName ??
                          t.archive.org.unidentifiedProjectLabel(
                            record.sourceProject.sourceProjectId ?? 'unknown'
                          )
                      )}
                    </span>
                  </>
                )}
            </div>
            {record.isArchived && (
              <span className="text-[#8C6D3F] dark:text-[#DFBE78] font-medium">
                {d.archivedBadge}
              </span>
            )}
          </div>

          <h3 className="text-lg sm:text-xl font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] wrap-anywhere">
            {displayTitle}
          </h3>
        </div>

        {/* Project, Folder, Content Status & Tags Controls */}
        <div className="pt-3.5 border-t border-[#1E1F1C]/8 dark:border-white/10 space-y-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/10 dark:border-white/12 max-w-full min-w-0">
              <FolderKanban className="w-3.5 h-3.5 text-[#2F5E4E] dark:text-[#78C4A8] shrink-0" />
              <select
                value={record.projectId ?? ''}
                onChange={(e) => handleAssignProject(e.target.value)}
                aria-label={t.archive.org.assignProjectAria}
                className="bg-transparent text-xs text-[#1E1F1C] dark:text-[#ECEAE4] focus:outline-none max-w-full min-w-0 cursor-pointer"
              >
                <option value="">{t.archive.org.noProjectOption}</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/10 dark:border-white/12 max-w-full min-w-0">
              <Folder className="w-3.5 h-3.5 text-[#4C6473] dark:text-[#7DA4B8] shrink-0" />
              <select
                value={record.folderId ?? ''}
                onChange={(e) => handleAssignFolder(e.target.value)}
                aria-label={t.archive.org.assignFolderAria}
                className="bg-transparent text-xs text-[#1E1F1C] dark:text-[#ECEAE4] focus:outline-none max-w-full min-w-0 cursor-pointer"
              >
                <option value="">{t.archive.org.noFolderOption}</option>
                {availableFolders.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/10 dark:border-white/12 max-w-full min-w-0">
              <span className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93] shrink-0">
                {t.buddyContext.contentStatusLabel}
              </span>
              <select
                value={record.contentStatus ?? 'current'}
                onChange={(e) =>
                  onUpdateRecord({
                    ...record,
                    contentStatus: e.target.value as ContentStatus,
                    contentStatusUpdatedAt: Date.now(),
                    updatedAt: Date.now(),
                  })
                }
                aria-label={t.buddyContext.contentStatusLabel}
                className="bg-transparent text-xs text-[#1E1F1C] dark:text-[#ECEAE4] focus:outline-none max-w-full min-w-0 cursor-pointer"
              >
                {(
                  [
                    'current',
                    'outdated',
                    'incorrect',
                    'needs_review',
                    'unverified',
                  ] as ContentStatus[]
                ).map((st) => (
                  <option key={st} value={st}>
                    {t.buddyContext.contentStatuses[st]}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {/* Multi-Tag Chips & Quick Inline Tag Adder */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 text-[11px] text-[#6E6C66] dark:text-[#9D9A93] mr-0.5">
              <Tag className="w-3 h-3" />
              <span>{t.archive.org.assignTagsLabel}</span>
            </span>

            {assignedTags.map((tg) => (
              <span
                key={tg.id}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#EBF2EF] dark:bg-[#22352E] border border-[#2F5E4E]/25 text-[#2F5E4E] dark:text-[#88C7B0] text-[11px] font-medium max-w-full"
              >
                <span className="wrap-anywhere">#{tg.name}</span>
                <button
                  type="button"
                  onClick={() => handleToggleTagOnRecord(tg.id)}
                  aria-label={`${t.archive.org.deleteBtn} #${tg.name}`}
                  className="hover:text-red-700 dark:hover:text-red-400 cursor-pointer shrink-0"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}

            {unassignedTags.length > 0 && (
              <select
                value=""
                onChange={(e) => {
                  if (e.target.value) handleToggleTagOnRecord(e.target.value);
                }}
                aria-label={t.archive.org.assignTagsLabel}
                className="px-2 py-1 text-[11px] rounded-md bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/10 dark:border-white/12 text-[#5D5B55] dark:text-[#C2BEB5] cursor-pointer max-w-full"
              >
                <option value="">+ {t.archive.org.tagsTab}</option>
                {unassignedTags.map((tg) => (
                  <option key={tg.id} value={tg.id}>
                    #{tg.name}
                  </option>
                ))}
              </select>
            )}

            <form
              onSubmit={handleInlineAddTag}
              className="inline-flex items-center gap-1 max-w-full"
            >
              <input
                type="text"
                value={inlineTagInput}
                onChange={(e) => setInlineTagInput(e.target.value)}
                placeholder={t.archive.org.addInlineTagPlaceholder}
                className="w-32 sm:w-36 px-2 py-1 text-[11px] rounded-md bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4] focus:outline-none focus:border-[#2F5E4E]"
              />
              {inlineTagInput.trim() && (
                <button
                  type="submit"
                  className="inline-flex items-center gap-0.5 px-2 py-1 text-[11px] rounded-md bg-[#2F5E4E] text-white cursor-pointer shrink-0"
                >
                  <Plus className="w-3 h-3" />
                  <span>{t.archive.org.addTagBtn}</span>
                </button>
              )}
            </form>
          </div>
        </div>

        {/* Original vs Edited Version Switcher */}
        {hasEditedVersion && (
          <div className="pt-3.5 border-t border-[#1E1F1C]/8 dark:border-white/10 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#EFECE5] dark:bg-[#171816]">
              <button
                type="button"
                onClick={() => setViewVersion('working')}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  viewVersion === 'working'
                    ? 'bg-white dark:bg-[#2A2C29] text-[#1E1F1C] dark:text-[#ECEAE4] shadow-xs'
                    : 'text-[#5D5B55] dark:text-[#9D9A93]'
                }`}
              >
                {d.workingVersionTab(record.editedMessages?.length ?? 0)}
              </button>
              <button
                type="button"
                onClick={() => setViewVersion('original')}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  viewVersion === 'original'
                    ? 'bg-white dark:bg-[#2A2C29] text-[#1E1F1C] dark:text-[#ECEAE4] shadow-xs'
                    : 'text-[#5D5B55] dark:text-[#9D9A93]'
                }`}
              >
                {d.originalVersionTab(record.rawMessages.length)}
              </button>
            </div>
            <span className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93]">
              {d.originalReadOnlyNote}
            </span>
          </div>
        )}

        {/* Compact Collapsible Selective Buddy Access Dropdown */}
        <div className="pt-3 border-t border-[#1E1F1C]/8 dark:border-white/10">
          <button
            type="button"
            onClick={() => setBuddyPermsOpen((prev) => !prev)}
            aria-expanded={buddyPermsOpen}
            className="w-full flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/10 dark:border-white/12 hover:bg-[#F1EEE7] dark:hover:bg-[#1E201D] transition-colors cursor-pointer text-left"
          >
            <span className="flex items-center gap-2 min-w-0">
              <Shield
                className={`w-3.5 h-3.5 shrink-0 ${
                  isWholeAuthorisedForTarget || authorisedMessageCount > 0
                    ? 'text-[#2F5E4E] dark:text-[#78C4A8]'
                    : 'text-[#6E6C66] dark:text-[#9D9A93]'
                }`}
              />
              <span className="text-xs font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] wrap-anywhere">
                {d.buddyAccessHeading}
              </span>
            </span>

            <span className="flex items-center gap-2 shrink-0 text-[11px] font-tabular">
              <span
                className={`px-2 py-0.5 rounded-md font-medium ${
                  isWholeAuthorisedForTarget || authorisedMessageCount > 0
                    ? 'bg-[#EBF2EF] dark:bg-[#22352E] text-[#2F5E4E] dark:text-[#88C7B0]'
                    : 'bg-[#EFECE5] dark:bg-[#232421] text-[#5D5B55] dark:text-[#A8A49B]'
                }`}
              >
                {authorisedMessageCount} / {displayMessages.length}
              </span>
              <ChevronDown
                className={`w-3.5 h-3.5 text-[#6E6C66] dark:text-[#9D9A93] transition-transform ${
                  buddyPermsOpen ? 'rotate-180' : ''
                }`}
              />
            </span>
          </button>

          {buddyPermsOpen && (
            <div className="mt-2 p-3 rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/10 dark:border-white/12 space-y-2.5">
              <p className="text-xs text-[#6E6C66] dark:text-[#9D9A93] leading-relaxed wrap-anywhere">
                {d.buddyAccessDesc}
              </p>

              <div className="flex flex-wrap items-center gap-2 max-w-full">
                <label className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/12 text-xs max-w-full min-w-0">
                  <span className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93] shrink-0">
                    {t.buddyContext.permissions.targetBuddyLabel}
                  </span>
                  <select
                    value={targetBuddyId}
                    onChange={(e) => setTargetBuddyId(e.target.value)}
                    aria-label={t.buddyContext.permissions.targetBuddyLabel}
                    className="bg-transparent text-xs text-[#1E1F1C] dark:text-[#ECEAE4] focus:outline-none max-w-[170px] min-w-0 cursor-pointer"
                  >
                    <option value="__all__">
                      {t.buddyContext.permissions.allBuddiesOption}
                    </option>
                    <option value={DEFAULT_BUDDY_ID}>
                      {t.buddyContext.permissions.defaultBuddyOption}
                    </option>
                    {aiConnections.map((conn) => (
                      <option key={conn.id} value={conn.id}>
                        {conn.displayName}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/12 text-xs font-medium text-[#1E1F1C] dark:text-[#ECEAE4] cursor-pointer max-w-full">
                  <input
                    type="checkbox"
                    checked={isWholeAuthorisedForTarget}
                    onChange={toggleWholeConversationAccess}
                    className="w-4 h-4 accent-[#2F5E4E] cursor-pointer shrink-0"
                  />
                  <span className="wrap-anywhere">{d.allowWholeConversation}</span>
                </label>
              </div>

              <div className="text-[11.5px] text-[#5D5B55] dark:text-[#A8A49B] font-tabular wrap-anywhere">
                {d.buddyAccessStatus(authorisedMessageCount, displayMessages.length)}
                {!isWholeAuthorisedForTarget && d.buddyAccessHint}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Personal Notes (Stored Separately from Original Transcript) */}
      {showNotePanel && (
        <div className="rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2 mb-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
              <StickyNote className="w-4 h-4 text-[#8C6D3F]" />
              <span>{d.personalNotesHeading}</span>
            </div>
          </div>
          <textarea
            rows={3}
            value={record.userNotes ?? ''}
            onChange={(e) =>
              onUpdateRecord({
                ...record,
                userNotes: e.target.value,
                updatedAt: Date.now(),
              })
            }
            placeholder={d.personalNotesPlaceholder}
            className="w-full rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/10 dark:border-white/12 px-3 py-2 text-xs leading-relaxed text-[#1E1F1C] dark:text-[#ECEAE4] focus:outline-none focus:border-[#2F5E4E]"
          />
        </div>
      )}

      {/* Individual Message Selection Mode Bar (non-sticky to avoid colliding with persistent Search toolbar) */}
      {selectionMode && (
        <div className="rounded-xl bg-[#EBF2EF] dark:bg-[#22352E] border border-[#2F5E4E]/30 px-4 py-3 space-y-2.5 max-w-full">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] font-tabular">
              {d.selectionModeStatus(selectedMsgIds.length)}
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={handleSelectAll}
                className="px-2.5 py-1 text-xs rounded bg-white dark:bg-[#1C1D1B] border border-[#1E1F1C]/12 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4] cursor-pointer"
              >
                {d.selectAll}
              </button>
              <button
                type="button"
                onClick={handleDeselectAll}
                className="px-2.5 py-1 text-xs rounded bg-white dark:bg-[#1C1D1B] border border-[#1E1F1C]/12 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4] cursor-pointer"
              >
                {d.deselectAll}
              </button>
              <button
                type="button"
                disabled={selectedMsgIds.length === 0}
                onClick={() => handleBatchAuthorizeSelected(true)}
                className="px-2.5 py-1 text-xs rounded bg-[#2F5E4E] text-white disabled:opacity-40 cursor-pointer"
              >
                {d.authoriseSelected}
              </button>
              <button
                type="button"
                disabled={selectedMsgIds.length === 0}
                onClick={() => handleBatchAuthorizeSelected(false)}
                className="px-2.5 py-1 text-xs rounded bg-white dark:bg-[#1C1D1B] border border-[#1E1F1C]/12 dark:border-white/15 text-[#4F4D47] dark:text-[#C2BEB5] disabled:opacity-40 cursor-pointer"
              >
                {d.revokeSelected}
              </button>
              <button
                type="button"
                disabled={selectedMsgIds.length === 0}
                onClick={() => setConfirmDeleteMessages(true)}
                className="px-2.5 py-1 text-xs rounded bg-red-700 text-white disabled:opacity-40 cursor-pointer"
              >
                {d.deleteSelected}
              </button>
              <button
                type="button"
                onClick={handleCancelSelection}
                className="px-2.5 py-1 text-xs text-[#4F4D47] dark:text-[#C2BEB5] hover:text-[#1E1F1C] dark:hover:text-white cursor-pointer"
              >
                {d.cancelSelection}
              </button>
            </div>
          </div>

          {confirmDeleteMessages && selectedMsgIds.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#2F5E4E]/20 text-xs text-red-900 dark:text-red-200">
              <span>{d.confirmDeleteMsgsText(selectedMsgIds.length)}</span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleDeleteSelectedMessages}
                  className="px-2.5 py-1 rounded bg-red-700 text-white cursor-pointer"
                >
                  {d.confirmDeleteMsgsBtn}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteMessages(false)}
                  className="px-2.5 py-1 rounded bg-white dark:bg-[#1C1D1B] border border-[#1E1F1C]/15 cursor-pointer"
                >
                  {t.chat.cancel}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Conversation Transcript */}
      <div
        ref={transcriptContainerRef}
        className="rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-4 sm:p-5 space-y-4 min-w-0 max-w-full"
      >
        <div className="flex flex-wrap items-center justify-between gap-2.5 pb-3 border-b border-[#1E1F1C]/8 dark:border-white/10 min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] min-w-0">
            <FileText className="w-4 h-4 text-[#6E6C66] dark:text-[#9D9A93] shrink-0" />
            <span className="wrap-anywhere">
              {viewVersion === 'original'
                ? d.transcriptOriginalTitle
                : d.transcriptWorkingTitle}
            </span>
            <span className="text-[11px] font-normal text-[#6E6C66] dark:text-[#9D9A93] font-tabular">
              {d.totalMessagesCount(
                effectiveReadingMode === 'raw'
                  ? displayMessages.length
                  : activeTurns.length
              )}
            </span>
          </div>

          {/* Reading Mode Toggle: Beautified / Original / Raw Source */}
          <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#EFECE5] dark:bg-[#171816] max-w-full">
            {record.beautifiedData && (
              <button
                type="button"
                onClick={() => setReadingMode('beautified')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11.5px] font-medium rounded-md transition-colors cursor-pointer ${
                  effectiveReadingMode === 'beautified'
                    ? 'bg-white dark:bg-[#2A2C29] text-[#2F5E4E] dark:text-[#88C7B0] shadow-xs'
                    : 'text-[#5D5B55] dark:text-[#9D9A93] hover:text-[#1E1F1C] dark:hover:text-white'
                }`}
              >
                <Wand2 className="w-3 h-3 shrink-0" />
                <span>{rx.beautifiedTab}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setReadingMode('readable')}
              className={`px-2.5 py-1 text-[11.5px] font-medium rounded-md transition-colors cursor-pointer ${
                effectiveReadingMode === 'readable'
                  ? 'bg-white dark:bg-[#2A2C29] text-[#1E1F1C] dark:text-[#ECEAE4] shadow-xs'
                  : 'text-[#5D5B55] dark:text-[#9D9A93] hover:text-[#1E1F1C] dark:hover:text-white'
              }`}
            >
              {rx.readableTab}
            </button>
            <button
              type="button"
              onClick={() => setReadingMode('raw')}
              className={`px-2.5 py-1 text-[11.5px] font-medium rounded-md transition-colors cursor-pointer ${
                effectiveReadingMode === 'raw'
                  ? 'bg-white dark:bg-[#2A2C29] text-[#1E1F1C] dark:text-[#ECEAE4] shadow-xs'
                  : 'text-[#5D5B55] dark:text-[#9D9A93] hover:text-[#1E1F1C] dark:hover:text-white'
              }`}
            >
              {rx.rawTab}
            </button>
          </div>
        </div>

        {/* Beautification Provenance, Wording Audit & Table Source Mapping Banner */}
        {effectiveReadingMode === 'beautified' && record.beautifiedData && (() => {
          const bData = record.beautifiedData;
          const allTableMaps = bData.turns.flatMap((turn) =>
            (turn.tableSourceMaps ?? []).map((tm) => ({
              turnNumber: turn.turnNumber,
              map: tm,
            }))
          );
          const isAiAssisted = bData.provenance === 'ai_assisted' || bData.mode === 'ai_assisted';
          const isStructured = bData.provenance === 'structured_source';
          const st = bData.stats;
          const summary = rx.statsSummary(
            st.headingsCount,
            st.listsCount,
            st.quotesCount,
            st.tablesCount ?? 0,
            st.codeBlocksCount,
            st.ambiguousParagraphsPreserved,
            st.ambiguousTablesPreserved ?? 0
          );
          const failedWordingTurns = bData.turns.filter(
            (turn) => turn.wordingAudit && !turn.wordingAudit.preserved
          );

          return (
            <div
              className={`rounded-lg border px-3.5 py-2.5 text-xs space-y-2.5 min-w-0 ${
                isStructured
                  ? 'bg-[#EBF2EF]/75 dark:bg-[#1E2E28] border-[#2F5E4E]/25 text-[#22463A] dark:text-[#A9D7C5]'
                  : isAiAssisted
                    ? 'bg-[#EEF2F6] dark:bg-[#1E252D] border-[#4C6473]/30 text-[#263844] dark:text-[#B9D0DE]'
                    : 'bg-[#FAF4E8] dark:bg-[#2B251B] border-[#C9A66B]/35 text-[#664A1E] dark:text-[#E8CC95]'
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-2.5 min-w-0">
                <div className="flex items-start gap-2 min-w-0 flex-1">
                  {isStructured ? (
                    <Check className="w-4 h-4 shrink-0 mt-0.5 text-[#2F5E4E] dark:text-[#78C4A8]" />
                  ) : isAiAssisted ? (
                    <Sparkles className="w-4 h-4 shrink-0 mt-0.5 text-[#4C6473] dark:text-[#8FB4C7]" />
                  ) : (
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#9C6F25] dark:text-[#E4B865]" />
                  )}
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-semibold">
                      <span>
                        {isStructured
                          ? rx.structuredTitle
                          : isAiAssisted
                            ? rx.aiAssistedTitle
                            : rx.plaintextTitle}
                      </span>
                      {isAiAssisted && bData.aiModelMeta ? (
                        <span className="text-[10.5px] font-normal px-1.5 py-0.5 rounded bg-white/70 dark:bg-black/25 border border-current/20">
                          {bData.aiModelMeta.isLocalModel
                            ? rx.localModelBadge
                            : rx.externalModelBadge}{' '}
                          · {bData.aiModelMeta.modelIdentifier}
                        </span>
                      ) : (
                        <span className="text-[10.5px] font-normal opacity-80">
                          {rx.localOnlyBadge}
                        </span>
                      )}
                      {bData.hasUncertainFormatting && (
                        <span className="text-[10.5px] font-medium underline underline-offset-2">
                          {rx.uncertainBadge}
                        </span>
                      )}
                    </div>
                    <p className="text-[11.5px] leading-relaxed opacity-90 wrap-anywhere">
                      {isStructured
                        ? rx.structuredDesc
                        : isAiAssisted
                          ? rx.aiAssistedDesc
                          : rx.plaintextDesc}
                    </p>
                    {summary && (
                      <div className="text-[11px] font-tabular opacity-85 wrap-anywhere">
                        {summary}
                      </div>
                    )}
                    {isAiAssisted && (
                      <div className="text-[11px] font-medium">
                        {failedWordingTurns.length === 0
                          ? `✓ ${rx.wordingPassBadge}`
                          : `⚠ ${rx.wordingWarnBadge(
                              Math.min(
                                ...failedWordingTurns.map(
                                  (tItem) => tItem.wordingAudit?.similarity ?? 0
                                )
                              )
                            )}`}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setReadingMode('raw')}
                    className="px-2 py-1 rounded text-[11px] font-medium bg-white/85 dark:bg-[#171816]/80 border border-current/20 hover:opacity-85 cursor-pointer"
                  >
                    {rx.inspectRawBtn}
                  </button>
                  <button
                    type="button"
                    onClick={() => setBeautifyMenuOpen(true)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium bg-white/85 dark:bg-[#171816]/80 border border-current/20 hover:opacity-85 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>{rx.rebeautifyBtn}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleClearBeautifiedView}
                    className="px-2 py-1 rounded text-[11px] opacity-80 hover:opacity-100 underline underline-offset-2 cursor-pointer"
                  >
                    {rx.clearBeautifyBtn}
                  </button>
                </div>
              </div>

              {allTableMaps.length > 0 && (
                <div className="pt-2 border-t border-current/15 space-y-2">
                  <button
                    type="button"
                    onClick={() => setShowSourceMaps((prev) => !prev)}
                    className="inline-flex items-center gap-1 text-[11px] font-medium underline underline-offset-2 cursor-pointer"
                  >
                    <ChevronDown
                      className={`w-3.5 h-3.5 transition-transform ${
                        showSourceMaps ? 'rotate-180' : ''
                      }`}
                    />
                    <span>{rx.sourceMapToggle(allTableMaps.length)}</span>
                  </button>

                  {showSourceMaps && (
                    <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                      {allTableMaps.map(({ turnNumber, map }, idx) => (
                        <div
                          key={`tmap_${turnNumber}_${map.tableIndex}_${idx}`}
                          className="rounded-md bg-white/80 dark:bg-[#171816]/80 border border-current/15 p-2.5 text-[11px] space-y-1.5"
                        >
                          <div className="flex flex-wrap items-center gap-2 font-semibold">
                            <span>
                              #{turnNumber} · {rx.tableSourceRowLabel(map.tableIndex)}
                            </span>
                            <span className="font-normal opacity-80">
                              {rx.methodLabels[map.method] ?? map.method}
                            </span>
                            <span className="font-normal opacity-80">
                              ·{' '}
                              {map.confidence === 'high'
                                ? rx.confidenceHigh
                                : rx.confidenceMedium}
                            </span>
                          </div>
                          <div className="opacity-85 wrap-anywhere font-mono text-[10.5px]">
                            Headers: {map.headers.join(' | ')}
                          </div>
                          <ul className="space-y-0.5 pl-3 list-disc opacity-80">
                            {map.rows.slice(0, 6).map((row, rIdx) => (
                              <li key={rIdx} className="wrap-anywhere">
                                {row.sourceLineIndices && row.sourceLineIndices.length > 0 && (
                                  <span className="font-mono mr-1">
                                    L{row.sourceLineIndices.map((n) => n + 1).join(',')}:
                                  </span>
                                )}
                                <span className="font-mono text-[10.5px]">
                                  {row.sourceExcerpt ?? row.cells.join(' | ')}
                                </span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })()}

        {effectiveReadingMode === 'readable' && (
          <div className="rounded-lg bg-[#F5F3EE] dark:bg-[#171816] border border-[#1E1F1C]/10 dark:border-white/10 px-3.5 py-2 text-[11.5px] text-[#5D5B55] dark:text-[#A8A49B] wrap-anywhere">
            {rx.originalNotice}
          </div>
        )}

        {effectiveReadingMode === 'raw' && (
          <div className="rounded-lg bg-[#F5F3EE] dark:bg-[#171816] border border-[#1E1F1C]/10 dark:border-white/10 px-3.5 py-2 text-[11.5px] text-[#5D5B55] dark:text-[#A8A49B] wrap-anywhere">
            {rx.rawNotice}
          </div>
        )}

        {(() => {
          // Fresh counter per render pass so <mark data-search-match-index> is strictly 0..N-1
          const renderMatchCounter = { current: 0 };

          if (effectiveReadingMode === 'raw') {
            if (displayMessages.length === 0) {
              return (
                <p className="text-xs text-[#6E6C66] dark:text-[#9D9A93] py-6 text-center">
                  {d.noWorkingMessages}
                </p>
              );
            }
            return (
              <div className="space-y-3.5">
                {displayMessages.map((msg, idx) => {
                  const isUserMsg = msg.role === 'user';
                  const isCopied = copiedTurnKey === `raw_${msg.id}`;
                  const isCopyFailed = copyFailedTurnKey === `raw_${msg.id}`;
                  return (
                    <article
                      key={`raw_${msg.id}`}
                      className={`rounded-xl p-3.5 sm:p-4 border min-w-0 max-w-full ${
                        isUserMsg
                          ? 'bg-[#F4F8F6] dark:bg-[#1C2320] border-[#2F5E4E]/20 dark:border-[#6BAF96]/20'
                          : 'bg-[#FAF9F5] dark:bg-[#181917] border-[#1E1F1C]/10 dark:border-white/10'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 mb-2.5 border-b border-[#1E1F1C]/8 dark:border-white/8 text-[11px] text-[#6E6C66] dark:text-[#9D9A93]">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0">
                          <span className="font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] wrap-anywhere">
                            {msg.speakerName || msg.role}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-tabular">#{idx + 1}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-tabular">
                            {formatFullDateTime(msg.timestamp, language)}
                          </span>
                          {msg.modelName && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono text-[10.5px] break-all">
                                {msg.modelName}
                              </span>
                            </>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleCopySingleTurn(`raw_${msg.id}`, msg.content)}
                          aria-label={d.copy}
                          title={isCopied ? d.copied : isCopyFailed ? rx.copyFailed : d.copy}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] text-[#5D5B55] dark:text-[#A8A49B] hover:text-[#1E1F1C] dark:hover:text-white hover:bg-[#EFECE5] dark:hover:bg-white/10 transition-colors cursor-pointer"
                        >
                          {isCopied ? (
                            <Check className="w-3 h-3 text-[#2F5E4E] dark:text-[#78C4A8]" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                          <span>{isCopied ? d.copied : d.copy}</span>
                        </button>
                      </div>
                      <div className="text-[12.5px] leading-relaxed font-mono text-[#2C2D2A] dark:text-[#DDD9D0] min-w-0 max-w-full">
                        <HighlightedPlainText
                          text={msg.content}
                          highlightQuery={effectiveSearchQuery}
                          activeMatchGlobalIndex={activeMatchIndex}
                          matchCounterRef={renderMatchCounter}
                          caseSensitive={caseSensitive}
                        />
                      </div>
                    </article>
                  );
                })}
              </div>
            );
          }

          if (activeTurns.length === 0) {
            return (
              <p className="text-xs text-[#6E6C66] dark:text-[#9D9A93] py-6 text-center">
                {d.noWorkingMessages}
              </p>
            );
          }

          return (
            <div className="space-y-3.5">
              {activeTurns.map((turn) => {
                const isChecked = selectedMsgIds.includes(turn.sourceMessageId);
                const isMsgAuthorised = isMessageAuthorisedForTarget(turn.sourceMessageId);
                const isUserTurn = turn.role === 'user';
                const isCopied = copiedTurnKey === turn.key;
                const isCopyFailed = copyFailedTurnKey === turn.key;

                return (
                  <article
                    key={turn.key}
                    className={`flex items-start gap-3 rounded-xl p-3.5 sm:p-4 border transition-colors min-w-0 max-w-full ${
                      isChecked
                        ? 'bg-[#EBF2EF]/75 dark:bg-[#22352E]/60 border-[#2F5E4E]'
                        : isUserTurn
                          ? 'bg-[#F4F8F6] dark:bg-[#1C2320] border-[#2F5E4E]/20 dark:border-[#6BAF96]/20'
                          : 'bg-[#FAF9F5] dark:bg-[#181917] border-[#1E1F1C]/10 dark:border-white/10'
                    }`}
                  >
                    {selectionMode && turn.isPrimaryTurnForSource && (
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => toggleSelectMsg(turn.sourceMessageId)}
                        aria-label={d.selectMsgAria(turn.sourceMessageId)}
                        className="mt-1 w-4 h-4 accent-[#2F5E4E] cursor-pointer shrink-0"
                      />
                    )}

                    <div className="flex-1 min-w-0">
                      {/* Document Header Row */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 mb-2.5 border-b border-[#1E1F1C]/8 dark:border-white/8 text-[11px] text-[#6E6C66] dark:text-[#9D9A93]">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0">
                          <span
                            className={`inline-flex items-center gap-1.5 font-semibold wrap-anywhere ${
                              isUserTurn
                                ? 'text-[#2F5E4E] dark:text-[#78C4A8]'
                                : 'text-[#1E1F1C] dark:text-[#ECEAE4]'
                            }`}
                          >
                            {isUserTurn ? (
                              <User className="w-3.5 h-3.5 shrink-0" />
                            ) : (
                              <Bot className="w-3.5 h-3.5 shrink-0 text-[#4C6473] dark:text-[#8FB4C7]" />
                            )}
                            <span>{turn.speakerName}</span>
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-tabular">#{turn.turnNumber}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-tabular">
                            {formatFullDateTime(turn.timestamp, language)}
                          </span>
                          {turn.modelName && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono text-[10.5px] text-[#4C6473] dark:text-[#99B8C9] break-all">
                                {turn.modelName}
                              </span>
                            </>
                          )}
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => void handleCopySingleTurn(turn.key, turn.content)}
                            aria-label={d.copy}
                            title={isCopied ? d.copied : isCopyFailed ? rx.copyFailed : d.copy}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] text-[#5D5B55] dark:text-[#A8A49B] hover:text-[#1E1F1C] dark:hover:text-white hover:bg-[#EFECE5] dark:hover:bg-white/10 transition-colors cursor-pointer"
                          >
                            {isCopied ? (
                              <Check className="w-3 h-3 text-[#2F5E4E] dark:text-[#78C4A8]" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                            <span>{isCopied ? d.copied : d.copy}</span>
                          </button>

                          {turn.isPrimaryTurnForSource && (
                            <button
                              type="button"
                              disabled={isWholeAuthorisedForTarget}
                              onClick={() => toggleSingleMessageAccess(turn.sourceMessageId)}
                              title={
                                isWholeAuthorisedForTarget
                                  ? d.msgWholeAuthorisedTitle
                                  : isMsgAuthorised
                                    ? d.msgRevokeTitle
                                    : d.msgAuthoriseTitle
                              }
                              className={`flex items-center gap-1 px-2 py-1 rounded text-[11px] transition-colors cursor-pointer disabled:cursor-default max-w-full ${
                                isMsgAuthorised
                                  ? 'text-[#2F5E4E] dark:text-[#78C4A8] bg-[#EBF2EF] dark:bg-[#22352E]'
                                  : 'text-[#7A7770] dark:text-[#9D9A93] hover:bg-[#EFECE5] dark:hover:bg-white/10'
                              }`}
                            >
                              {isMsgAuthorised ? (
                                <Shield className="w-3 h-3 shrink-0" />
                              ) : (
                                <ShieldOff className="w-3 h-3 shrink-0" />
                              )}
                              <span className="wrap-anywhere">
                                {isMsgAuthorised ? d.msgAuthorised : d.msgUnauthorised}
                              </span>
                            </button>
                          )}
                        </div>
                      </div>

                      {effectiveReadingMode === 'beautified' ? (() => {
                        const bTurn = turn as ArchiveBeautifiedData['turns'][number];
                        return (
                          <div className="space-y-2.5 min-w-0 max-w-full">
                            <ReadableMessageBody
                              content={turn.content}
                              presentationMode="beautified"
                              highlightQuery={effectiveSearchQuery}
                              activeMatchGlobalIndex={activeMatchIndex}
                              matchCounterRef={renderMatchCounter}
                              caseSensitive={caseSensitive}
                            />
                            {bTurn.aiNotes && (
                              <p className="text-[11px] italic text-[#5D5B55] dark:text-[#A8A49B] pt-1 border-t border-[#1E1F1C]/8 dark:border-white/8 wrap-anywhere">
                                {bTurn.aiNotes}
                              </p>
                            )}
                            {bTurn.wordingAudit && !bTurn.wordingAudit.preserved && (
                              <div className="text-[11px] text-[#8C6D3F] dark:text-[#E4B865] bg-[#FAF4E8] dark:bg-[#2B251B] border border-[#C9A66B]/30 rounded-md px-2.5 py-1.5 wrap-anywhere">
                                ⚠ {rx.wordingWarnBadge(bTurn.wordingAudit.similarity)}
                              </div>
                            )}
                          </div>
                        );
                      })() : (
                        <div className="text-[13.5px] leading-relaxed text-[#252622] dark:text-[#E2DFD7] min-w-0 max-w-full">
                          <HighlightedPlainText
                            text={turn.content}
                            highlightQuery={effectiveSearchQuery}
                            activeMatchGlobalIndex={activeMatchIndex}
                            matchCounterRef={renderMatchCounter}
                            caseSensitive={caseSensitive}
                          />
                        </div>
                      )}

                      {turn.isPrimaryTurnForSource && onSaveAnnotation && onDeleteAnnotation && (
                        <MessageAnnotationsBlock
                          targetKind="archive_message"
                          containerId={record.id}
                          messageId={turn.sourceMessageId}
                          parentMessageAuthorised={isMsgAuthorised}
                          annotations={messageAnnotations}
                          aiConnections={aiConnections}
                          onSaveAnnotation={onSaveAnnotation}
                          onDeleteAnnotation={onDeleteAnnotation}
                        />
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          );
        })()}
      </div>

      {/* AI-Assisted Beautification Preview Modal (Review before applying) */}
      {aiPreviewData && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={rx.previewTitle}
          className="fixed inset-0 z-50 h-[100dvh] w-full bg-black/55 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4"
        >
          <div className="w-full max-w-4xl max-h-[calc(100dvh-1rem)] sm:max-h-[calc(100dvh-2rem)] flex flex-col rounded-2xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/15 dark:border-white/15 shadow-2xl overflow-hidden">
            {/* Pinned Header */}
            <div className="shrink-0 px-4 sm:px-5 py-3.5 border-b border-[#1E1F1C]/10 dark:border-white/10 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <h4 className="text-sm sm:text-base font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                      {rx.previewTitle}
                    </h4>
                    {aiPreviewData.aiModelMeta && (
                      <span className="px-2 py-0.5 rounded text-[10.5px] font-medium bg-[#EEF2F6] dark:bg-[#1E252D] text-[#263844] dark:text-[#B9D0DE]">
                        {aiPreviewData.aiModelMeta.isLocalModel
                          ? rx.localModelBadge
                          : rx.externalModelBadge}{' '}
                        · {aiPreviewData.aiModelMeta.modelIdentifier}
                      </span>
                    )}
                  </div>
                  <p className="text-[11.5px] text-[#5D5B55] dark:text-[#A8A49B] leading-relaxed wrap-anywhere">
                    {rx.previewSubtitle}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleRejectAiPreview}
                  aria-label={rx.previewRejectBtn}
                  className="p-1.5 rounded-lg text-[#5D5B55] dark:text-[#A8A49B] hover:bg-[#EFECE5] dark:hover:bg-white/10 cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#EFECE5] dark:bg-[#171816]">
                  <button
                    type="button"
                    onClick={() => setPreviewTab('proposed')}
                    className={`px-3 py-1 text-xs font-medium rounded-md cursor-pointer ${
                      previewTab === 'proposed'
                        ? 'bg-white dark:bg-[#2A2C29] text-[#2F5E4E] dark:text-[#88C7B0] shadow-xs'
                        : 'text-[#5D5B55] dark:text-[#9D9A93]'
                    }`}
                  >
                    {rx.previewProposedTab}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewTab('original')}
                    className={`px-3 py-1 text-xs font-medium rounded-md cursor-pointer ${
                      previewTab === 'original'
                        ? 'bg-white dark:bg-[#2A2C29] text-[#1E1F1C] dark:text-[#ECEAE4] shadow-xs'
                        : 'text-[#5D5B55] dark:text-[#9D9A93]'
                    }`}
                  >
                    {rx.previewOriginalTab}
                  </button>
                </div>

                {(() => {
                  const hasDrift = aiPreviewData.turns.some(
                    (turn) => turn.wordingAudit && !turn.wordingAudit.preserved
                  );
                  return (
                    <span
                      className={`text-[11px] font-medium px-2 py-0.5 rounded ${
                        hasDrift
                          ? 'bg-[#FAF4E8] dark:bg-[#2B251B] text-[#8C6D3F] dark:text-[#E4B865]'
                          : 'bg-[#EBF2EF] dark:bg-[#1E2E28] text-[#2F5E4E] dark:text-[#88C7B0]'
                      }`}
                    >
                      {hasDrift
                        ? rx.wordingWarnBadge(
                            Math.min(
                              ...aiPreviewData.turns
                                .filter((turn) => turn.wordingAudit)
                                .map((turn) => turn.wordingAudit?.similarity ?? 1)
                            )
                          )
                        : `✓ ${rx.wordingPassBadge}`}
                    </span>
                  );
                })()}
              </div>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-4">
              {aiPreviewData.warnings && aiPreviewData.warnings.length > 0 && (
                <div className="rounded-lg bg-[#FAF4E8] dark:bg-[#2B251B] border border-[#C9A66B]/35 p-3 text-xs text-[#664A1E] dark:text-[#E8CC95] space-y-1">
                  <div className="font-semibold">{rx.previewWarningsTitle}</div>
                  <ul className="list-disc pl-4 space-y-0.5 text-[11px]">
                    {aiPreviewData.warnings.map((w, idx) => (
                      <li key={idx} className="wrap-anywhere">
                        {w}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {previewTab === 'proposed' ? (
                <div className="space-y-3.5">
                  {aiPreviewData.turns.map((turn) => (
                    <article
                      key={`prev_${turn.key}`}
                      className="rounded-xl border border-[#1E1F1C]/10 dark:border-white/10 bg-[#FAF9F5] dark:bg-[#181917] p-3.5 sm:p-4 space-y-2.5 min-w-0 max-w-full"
                    >
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#6E6C66] dark:text-[#9D9A93] pb-2 border-b border-[#1E1F1C]/8 dark:border-white/8">
                        <span className="font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                          {turn.speakerName}
                        </span>
                        <span className="font-tabular">#{turn.turnNumber}</span>
                        {turn.wordingAudit && (
                          <span
                            className={`ml-auto text-[10.5px] font-medium ${
                              turn.wordingAudit.preserved
                                ? 'text-[#2F5E4E] dark:text-[#78C4A8]'
                                : 'text-[#8C6D3F] dark:text-[#E4B865]'
                            }`}
                          >
                            {Math.round(turn.wordingAudit.similarity * 100)}%
                          </span>
                        )}
                      </div>
                      <ReadableMessageBody
                        content={turn.content}
                        presentationMode="beautified"
                      />
                      {turn.tableSourceMaps && turn.tableSourceMaps.length > 0 && (
                        <div className="pt-2 border-t border-[#1E1F1C]/8 dark:border-white/8 space-y-1 text-[10.5px] text-[#5D5B55] dark:text-[#A8A49B]">
                          {turn.tableSourceMaps.map((tm) => (
                            <div key={tm.tableIndex} className="wrap-anywhere">
                              <span className="font-semibold">
                                {rx.tableSourceRowLabel(tm.tableIndex)}
                              </span>{' '}
                              ({tm.confidence === 'high' ? rx.confidenceHigh : rx.confidenceMedium}) —{' '}
                              {tm.headers.join(' | ')}
                            </div>
                          ))}
                        </div>
                      )}
                      {turn.aiNotes && (
                        <p className="text-[11px] italic text-[#5D5B55] dark:text-[#A8A49B] wrap-anywhere">
                          {turn.aiNotes}
                        </p>
                      )}
                    </article>
                  ))}
                </div>
              ) : (
                <div className="space-y-3.5">
                  {resolvedTranscript.turns.map((turn) => (
                    <article
                      key={`orig_${turn.key}`}
                      className="rounded-xl border border-[#1E1F1C]/10 dark:border-white/10 bg-[#FAF9F5] dark:bg-[#181917] p-3.5 sm:p-4 space-y-2.5 min-w-0 max-w-full"
                    >
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#6E6C66] dark:text-[#9D9A93] pb-2 border-b border-[#1E1F1C]/8 dark:border-white/8">
                        <span className="font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                          {turn.speakerName}
                        </span>
                        <span className="font-tabular">#{turn.turnNumber}</span>
                      </div>
                      <div className="text-[13.5px] leading-relaxed text-[#252622] dark:text-[#E2DFD7]">
                        <HighlightedPlainText text={turn.content} />
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>

            {/* Pinned Footer */}
            <div className="shrink-0 px-4 sm:px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] border-t border-[#1E1F1C]/10 dark:border-white/10 bg-[#FAF9F5] dark:bg-[#1A1B19] flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={handleRejectAiPreview}
                className="px-3.5 py-2 rounded-lg text-xs font-medium bg-white dark:bg-[#232421] border border-[#1E1F1C]/15 dark:border-white/15 text-[#4F4D47] dark:text-[#C2BEB5] hover:bg-[#EFECE5] dark:hover:bg-white/10 cursor-pointer"
              >
                {rx.previewRejectBtn}
              </button>
              <button
                type="button"
                onClick={() => {
                  setAiPreviewData(null);
                  void handleRunAiBeautification();
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-white dark:bg-[#232421] border border-[#2F5E4E]/30 text-[#2F5E4E] dark:text-[#88C7B0] hover:bg-[#EBF2EF] dark:hover:bg-[#22352E] cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{rx.previewRerunBtn}</span>
              </button>
              <button
                type="button"
                onClick={handleAcceptAiPreview}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-[#2F5E4E] text-white hover:bg-[#264D40] cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{rx.previewAcceptBtn}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
