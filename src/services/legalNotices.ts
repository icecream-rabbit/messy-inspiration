import { AppLanguage, LegalNoticeDocId, LegalNoticeState } from '../types/models';

/**
 * Internal implementation verification notes (non-user-facing):
 * - Local storage: Workspace records & media blobs live in IndexedDB (`messy-inspiration-db`),
 *   lightweight UI preferences live in `localStorage`, and offline app assets use the Service Worker
 *   Cache API (`vite-plugin-pwa`). IndexedDB and `localStorage` are not encrypted by the application.
 * - Export credential exclusion: Both ZIP and JSON exports strip `apiKeySecret` from `aiConnections`
 *   (`src/services/dataPortability.ts`), and `sync_service_config` is not included in exports.
 *   TXT export writes plain text content without credentials.
 * - Remote Sync: Disabled by default (`syncEngine.ts`). When enabled with a custom URL, syncs only
 *   `messy_space`, `canvas_item`, `creative_canvas`, `chat_thread`, `archive_record`, `creative_preview`,
 *   and `ai_summary`. Private `personalTemplates` (`isPrivateLocal: true`) are strictly local and excluded
 *   from remote sync. `stripBlobsForTransport()` removes binary blobs (`blob`) from `canvas_item`,
 *   `creative_canvas`, and `chat_thread` attachments; AI API keys (`AI_CONNECTIONS`) are never synced.
 * - AI Mode vs Anti-AI Mode: `assertAiModeAllowed()` blocks Buddy chat, AI summaries, and endpoint tests
 *   in Anti-AI Mode (`src/services/workspaceMode.ts`). In AI Mode, Buddy chat sends system prompt,
 *   up to 12 recent history messages, current text prompt, and up to 6 messages per authorised archive
 *   record (`aiBuddyService.ts`); AI Summary sends system prompt and text excerpts up to 7,000 chars per
 *   selected authorised source (`aiSummaryService.ts`).
 * - Other external browser requests: Manual link check in `SourceReferenceTrackerView` sends `fetch` to
 *   the checked URL (`referenceUtils.ts`). `index.html` loads Google Fonts (`fonts.googleapis.com` /
 *   `fonts.gstatic.com`), cached via Workbox (`vite.config.ts`).
 * - Deletion scope: Deleting records or resetting demo data modifies/clears workspace IndexedDB stores
 *   (`db.ts`), and does not automatically purge `localStorage` preferences or Service Worker caches.
 */

export const CURRENT_NOTICE_VERSION = '2026-12-draft-1';
export const LEGAL_NOTICE_STORAGE_KEY = 'messy_inspiration_legal_notice_v1';

export interface NoticeSectionBlock {
  heading: string;
  paragraphs?: string[];
  bullets?: string[];
}

export interface LegalNoticeDocument {
  id: LegalNoticeDocId;
  title: string;
  subtitle: string;
  sections: NoticeSectionBlock[];
}

export interface LegalNoticeBundle {
  draftBannerTitle: string;
  draftBannerBody: string;
  aboutProjectTitle: string;
  aboutProjectItems: Array<{ label: string; value: string }>;
  welcome: {
    badge: string;
    title: string;
    intro: string;
    points: Array<{ title: string; desc: string }>;
    updateNoticeNote: string;
    readDocsHint: string;
    acknowledgeBtn: string;
    remindLaterBtn: string;
  };
  consent: {
    externalAiTitle: string;
    externalAiDesc: string;
    externalAiCheckbox: string;
    externalAiRequiredHint: string;
    remoteSyncTitle: string;
    remoteSyncDesc: string;
    remoteSyncCheckbox: string;
    remoteSyncRequiredHint: string;
    consentRecordedLabel: (dateText: string) => string;
  };
  docs: Record<LegalNoticeDocId, LegalNoticeDocument>;
}

export function readCachedLegalNoticeState(): LegalNoticeState | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(LEGAL_NOTICE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LegalNoticeState>;
    if (!parsed || typeof parsed.noticeVersion !== 'string') return null;
    return {
      noticeVersion: parsed.noticeVersion,
      welcomeDismissedAt: parsed.welcomeDismissedAt,
      externalAiConsentAt: parsed.externalAiConsentAt,
      remoteSyncConsentAt: parsed.remoteSyncConsentAt,
    };
  } catch {
    return null;
  }
}

export function writeCachedLegalNoticeState(state: LegalNoticeState): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(LEGAL_NOTICE_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota or private mode failures
  }
}

/**
 * Canonical English notice bundle — source text for all translations below.
 */
const NOTICES_EN: LegalNoticeBundle = {
  draftBannerTitle: 'Informational Drafts',
  draftBannerBody:
    'Messy Inspiration is an independently built creative workspace. The notices below describe how the app handles your data in plain language based on its current design. They are informational drafts, not formal legal advice, and do not claim statutory certification.',
  aboutProjectTitle: 'About This Project',
  aboutProjectItems: [
    { label: 'Maintained by', value: 'An independent creator' },
    { label: 'Last Updated', value: '2026-12-10' },
  ],
  welcome: {
    badge: 'Local-First Creative Workspace · Quick Overview',
    title: 'Welcome to Messy Inspiration',
    intro:
      'Messy Inspiration is a lightweight, offline-capable personal creative workspace. Your creative materials are stored in your own browser and device by default, without a mandatory account or forced cloud upload.',
    points: [
      {
        title: 'Stored Locally by Default',
        desc: 'Notes, canvases, images, snapshots, and journals live in your browser’s IndexedDB (messy-inspiration-db), preferences in Local Storage, and the offline shell in the Service Worker Cache API. Browser storage is not permanent file storage or an encrypted vault.',
      },
      {
        title: 'AI Is Completely Optional',
        desc: 'Switch between AI Mode and Anti-AI Mode anytime under Settings → Workspace Experience. Anti-AI Mode sends zero AI API requests; AI Mode sends prompts or selected content only when you configure and trigger a connected AI service.',
      },
      {
        title: 'Keep Your Own Backups',
        desc: 'Local data can be lost when clearing site data, closing Private/Incognito windows, switching browsers or devices, opening the app from a different website address (domain or origin), or experiencing storage eviction. Export regular ZIP backups in Settings → Data Management.',
      },
    ],
    updateNoticeNote:
      'The workspace notices have been updated. Review the key points below or open any full notice in Settings → About & Notices.',
    readDocsHint:
      'Read the full notices in Settings → About & Notices (no blanket agreement required):',
    acknowledgeBtn: 'Got it, enter workspace',
    remindLaterBtn: 'Close',
  },
  consent: {
    externalAiTitle: 'External AI Data Transmission Confirmation',
    externalAiDesc:
      'Using this connection sends your prompts, recent Buddy chat context, authorised archive excerpts, or selected source text directly from your browser to the external endpoint you entered, subject to that provider’s own privacy and retention policies.',
    externalAiCheckbox:
      'I understand that when I use this external AI endpoint, selected content leaves my device and is sent to that provider.',
    externalAiRequiredHint:
      'Please confirm external data transmission above before saving or testing a non-local external AI endpoint.',
    remoteSyncTitle: 'Remote Sync Transmission Confirmation',
    remoteSyncDesc:
      'Enabling custom remote sync transmits supported workspace text records and metadata (excluding binary images/attachments and local-only AI API keys) to the sync server URL you configured.',
    remoteSyncCheckbox:
      'I understand that enabling sync sends my local workspace records to the remote server I configured.',
    remoteSyncRequiredHint:
      'Please confirm remote sync transmission above before enabling an external sync endpoint.',
    consentRecordedLabel: (d) => `Confirmed on ${d}`,
  },
  docs: {
    privacy: {
      id: 'privacy',
      title: 'Privacy Notice',
      subtitle:
        'Plain-language explanation of what information the app handles, where it is stored, and when data leaves your device.',
      sections: [
        {
          heading: '1. Information the Application Handles',
          paragraphs: [
            'Messy Inspiration handles only the creative materials and settings you create, paste, or import locally across its separated workspaces—including multiple Messy Spaces (notes and attachments), Creative Canvases (alongside optional built-in element presets and private local Personal Templates), multiple Creative Previews (including Main Canon and isolated IF/AU/branching concepts), Creative Version snapshots, Source & Reference records (including locally stored images and rights notes), Manual Process Journal entries, and (in AI Mode) Buddy chats and imported external AI archives.',
            'If you choose to enter an AI API key or Remote Sync token in Settings, those credentials are stored locally in your browser database so your browser can send requests when you trigger them. Messy Inspiration has no user accounts, advertising trackers, or built-in analytics.',
          ],
        },
        {
          heading: '2. Local Storage, Workspace Separation & Security Boundaries',
          paragraphs: [
            'Your creative materials are stored locally by default. Workspace content and application records are stored in your browser’s IndexedDB (messy-inspiration-db), lightweight preferences (such as language, theme, and workspace mode) are stored in Local Storage, and the offline application shell is stored in the Service Worker Cache API.',
            'Messy Space, Creative Canvas, and Creative Preview operate as distinct, separated workspaces by design. Within Creative Preview, multiple projects and timelines (such as Main Canon versus IF Timelines, AU, Paro, or branching concepts) remain isolated by default—editing a branched or IF/AU preview never modifies Main Canon unless you explicitly link items as shared. Built-in layout and element presets ship inside the app, whereas Personal Templates you save stay strictly private and local on your device unless you choose to export them.',
            'Browser storage is not encrypted by the application and is not a permanent backup. Malicious scripts running in the same browser context or unauthorised access to your device could read locally stored data.',
          ],
        },
        {
          heading: '3. When Network Requests or Data Transfers Occur',
          paragraphs: [
            'By default, Messy Inspiration does not upload your creative materials to a developer server or external database. Normal online visits may still load external website resources, and your workspace content leaves your device only when you configure and actively use optional connected features:',
          ],
          bullets: [
            'Optional External AI Connections (AI Mode only): External AI providers only receive information when you configure an endpoint and actively trigger an AI feature. Depending on the feature you trigger, your browser sends only the specific prompt, context, or selected authorised excerpts you chose to submit (without binary file attachments). Simulated Buddy replies and Anti-AI Mode make zero AI API requests.',
            'Optional Remote Sync (disabled by default): Remote Sync only operates when you enter a custom sync server URL in Settings → Data Management and enable sync. When enabled, supported workspace text records and metadata (Spaces, Canvas items, Canvases, Previews, Buddy threads, external AI archives, and AI summaries) are transmitted, while Private Personal Templates, saved AI API keys, and binary media blobs (images and file attachments) are excluded and remain strictly local.',
            'Source URL Checks: When you manually click to check a source URL in Source & Reference Tracker, your browser may send a request to that external website.',
            'Google Fonts: When externally hosted fonts are loaded during online use, Google Fonts may receive requests for stylesheets and font files.',
          ],
        },
        {
          heading: '4. Third-Party Providers & Hosting Infrastructure',
          paragraphs: [
            'If you connect an external AI provider or custom sync server, any data you send to it is governed by that third party’s own privacy policy and retention practices, not Messy Inspiration.',
            'In addition, hosting infrastructure or content delivery networks may collect standard HTTP access logs (such as IP address, timestamp, and browser user-agent), depending on the actual hosting provider.',
          ],
        },
        {
          heading: '5. Managing, Exporting & Deleting Your Data',
          paragraphs: [
            'You can export full or selective backups (ZIP, JSON, TXT) anytime in Settings → Data Management—or export clean JSON template files that exclude private provenance links and media blobs. Both ZIP and JSON backups exclude saved AI API keys (and TXT exports plain text only without credentials). Keeping regular independent backups remains your responsibility.',
            'Deleting individual Spaces, Canvases, Previews, Personal Templates, or resetting sample data removes or replaces those records in the application’s IndexedDB stores, while browser-level preferences in Local Storage or offline shell files in the Service Worker Cache API remain until you clear site data through your browser controls.',
          ],
        },
        {
          heading: '6. Scope & Informational Nature',
          paragraphs: [
            'People may open this app from different countries and regions. This notice does not claim GDPR, UK GDPR, CCPA, or other statutory compliance certification and is provided as a practical informational draft. See About This Project below for maintenance details.',
          ],
        },
      ],
    },
    terms: {
      id: 'terms',
      title: 'Terms of Use',
      subtitle:
        'Plain-language terms explaining intended use, content ownership, and realistic responsibilities for an independent creative tool.',
      sections: [
        {
          heading: '1. Nature & Intended Use',
          paragraphs: [
            'Messy Inspiration is a lightweight, local-first personal workspace maintained by an independent creator for messy notes, visual canvases, concept previews, version snapshots, reference tracking, and manual process journaling. You may freely use AI Mode or Anti-AI Mode.',
          ],
        },
        {
          heading: '2. Ownership of Original & Imported Content',
          paragraphs: [
            'You retain ownership of the original creative materials you create in Messy Inspiration and any intellectual property rights that belong to you under applicable law. Messy Inspiration claims no ownership, publishing licence, or AI training rights over your content.',
            'Imported third-party content—such as external images, text, transcripts, or reference materials—remains subject to the rights and terms of its respective owners. You are responsible for ensuring you have permission to use or share imported materials.',
          ],
        },
        {
          heading: '3. User Responsibility for Content & Sources',
          paragraphs: [
            'You are responsible for the materials you store, import, or send to third-party AI or sync services, including ensuring you have permission to use them.',
            'Copyright, permission, commercial-use, and attribution fields in the Source & Reference Tracker are personal organizational notes—they allow recording uncertainty and are NOT legal determinations.',
          ],
        },
        {
          heading: '4. Technical Limitations & Backups',
          paragraphs: [
            'The application is provided on an "as is" and best-effort basis. Browser storage quotas, offline conditions, CORS restrictions on external URLs, or third-party AI/sync outages may limit or interrupt certain features. Keeping independent backups of important work remains your responsibility.',
          ],
        },
        {
          heading: '5. Reasonable Limitations of Responsibility',
          paragraphs: [
            'To the extent permitted by applicable law, the independent creator is not liable for data loss caused by clearing browser data, device failure, lack of backups, or third-party AI and sync services you choose to connect. Nothing in these terms excludes rights that cannot legally be waived, and these terms do not claim to guarantee legal protection or statutory compliance.',
          ],
        },
        {
          heading: '6. Updates & Project Info',
          paragraphs: [
            'These informational draft terms may be updated as the app evolves. Maintenance details are listed under About This Project below.',
          ],
        },
      ],
    },
    data_backup: {
      id: 'data_backup',
      title: 'Data & Backup Notice',
      subtitle:
        'Understand how browser-local persistence and website origins behave, and how to safeguard your creative work.',
      sections: [
        {
          heading: '1. How Local Storage Works',
          paragraphs: [
            'Your notes, canvases, locally stored images, snapshots, references, and journal entries live inside your browser’s IndexedDB (messy-inspiration-db). Preferences are saved in Local Storage, and the offline app shell is cached via the Service Worker Cache API so core and Anti-AI features continue working offline.',
          ],
        },
        {
          heading: '2. Browser Origins & When Local Data Can Be Lost',
          paragraphs: [
            'A website’s browser storage is associated with its exact origin, consisting of the protocol/scheme, host/domain, and port (for example, https://example.com). Different domains, subdomains, protocols, or ports generally have separate browser storage, while different paths under the same origin generally share the same browser storage. Different browsers and different browser profiles may also have separate storage.',
          ],
          bullets: [
            'Clearing browser site data or storage may delete IndexedDB records and locally stored images. Uninstalling a browser or deleting its user profile may also remove locally stored application data, depending on the browser and device.',
            'Data created in Private / Incognito browsing windows is normally discarded when the private session closes.',
            'Switching devices, switching browsers, changing browser profiles, or opening the app from a different origin does not automatically transfer local data.',
            'Device failure or severe storage pressure (browser storage eviction) can remove locally stored data.',
          ],
        },
        {
          heading: '3. How to Back Up and Restore',
          paragraphs: [
            'Do not treat browser storage on a single device as a permanent archive. Export regular backups:',
          ],
          bullets: [
            'Full or Selective ZIP Backup: Go to Settings → Data Management → Export and choose ZIP to preserve Spaces, Creative Canvases, Creative Previews, Private Personal Templates, locally stored images, attachments, version snapshots, references, and journal entries (saved AI API keys are omitted from export files for safety).',
            'Clean Template Sharing: To reuse or share a Canvas or Preview structure without personal notes or links, export a clean JSON template directly from the Personal Templates panel.',
            'Moving Across Browsers, Devices, or Origins: Export a ZIP backup in your current browser, then use Import on another browser, device, or origin (Merge or Replace).',
            'Browser Persistent Storage: Where supported, clicking "Request Persistent Storage" in Data Management may reduce automatic eviction risk—though it does not replace backups.',
          ],
        },
      ],
    },
  },
};

/**
 * Traditional Chinese translation of the English informational draft.
 */
const NOTICES_ZH_TW: LegalNoticeBundle = {
  draftBannerTitle: '資訊性草稿說明（翻譯版本）',
  draftBannerBody:
    'Messy Inspiration 是一個由獨立創作者開發的輕量創作工作區。以下內容為英文參考說明草稿之繁體中文翻譯，依據目前應用程式的實際運作方式以平實語言撰寫，僅供透明了解與參考，並非經獨立法律審閱之正式法律文件，亦不構成法律意見或合規認證。',
  aboutProjectTitle: '關於本專案',
  aboutProjectItems: [
    { label: '維護者', value: '獨立創作者' },
    { label: '最後更新', value: '2026-12-10' },
  ],
  welcome: {
    badge: '本地優先創作空間 · 快速概覽',
    title: '歡迎來到 Messy Inspiration',
    intro:
      'Messy Inspiration 是一個輕量、可離線使用的個人創作工作區。你的創作內容預設保存在自己的瀏覽器與裝置上，不需要註冊帳號，也不會強制上傳至雲端。',
    points: [
      {
        title: '資料預設留在本機',
        desc: '筆記、畫布、圖片、版本快照與日誌儲存在瀏覽器的 IndexedDB（messy-inspiration-db），偏好設定存於 Local Storage，離線介面外殼快取於 Service Worker Cache API。瀏覽器儲存並非永久檔案封存，也不是加密保險庫。',
      },
      {
        title: 'AI 功能完全可選',
        desc: '你可隨時在「設定 → 工作區體驗」切換 AI 模式或無 AI（Anti-AI）模式。無 AI 模式不會發送任何 AI API 請求；在 AI 模式下，僅於你自行設定並觸發連線時才會傳送提示詞或已選內容。',
      },
      {
        title: '請定期保留個人備份',
        desc: '清除網站資料、關閉無痕／私密瀏覽視窗、更換瀏覽器或裝置、從不同的網站網址（網域或來源 Origin）開啟應用，或發生瀏覽器清理／儲存空間回收時，本機資料可能會遺失。請定期在「設定 → 資料管理」匯出 ZIP 備份。',
      },
    ],
    updateNoticeNote:
      '工作區說明文件已更新。你可以先瀏覽下方重點，或隨時前往「設定 → 關於與聲明」閱讀完整文件。',
    readDocsHint: '前往「設定 → 關於與聲明」閱讀完整文件（無須勾選「全部同意」）：',
    acknowledgeBtn: '我已了解，進入工作區',
    remindLaterBtn: '關閉',
  },
  consent: {
    externalAiTitle: '外部 AI 連線資料傳輸確認',
    externalAiDesc:
      '此連線將從你的瀏覽器直接傳送提示詞、近期夥伴對話脈絡、授權讀取的存檔片段或已選取的來源文字至你輸入的外部端點，並受該服務提供者自身的隱私與保留政策規範。',
    externalAiCheckbox:
      '我了解使用此外部 AI 端點時，所選內容會離開我的裝置並傳送至上述服務提供者。',
    externalAiRequiredHint:
      '儲存或測試非本機（非 localhost）外部 AI 端點前，請先勾選上方的資料傳輸確認。',
    remoteSyncTitle: '遠端同步端點傳送確認',
    remoteSyncDesc:
      '啟用自訂遠端同步後，支援的工作區文字紀錄與中繼資料（不含二進位圖片／附件與僅存本機的 AI API 金鑰）會傳送至你設定的同步伺服器 URL。',
    remoteSyncCheckbox:
      '我了解啟用同步後，本機工作區資料將傳送至我自行設定的遠端伺服器。',
    remoteSyncRequiredHint: '啟用外部同步端點前，請先勾選上方的傳送確認。',
    consentRecordedLabel: (d) => `已於 ${d} 確認外傳說明`,
  },
  docs: {
    privacy: {
      id: 'privacy',
      title: '隱私說明（Privacy Notice）',
      subtitle: '以平實語言說明應用程式處理哪些資訊、資料存放位置，以及何時會離開你的裝置。',
      sections: [
        {
          heading: '1. 應用程式處理哪些資訊',
          paragraphs: [
            'Messy Inspiration 僅處理你在各自獨立的工作區內主動建立、貼上或匯入的創作內容與設定，包括：多個零散空間（筆記與附件）、創意畫布（含內建元素預設與僅存本機的個人範本）、多個創意預覽（含本篇與彼此隔離的 IF／AU／分支版本）、創意版本快照、來源與參考追蹤紀錄（含儲存在本機的圖片與權利備註）、手動創作歷程日誌，以及（在 AI 模式下）夥伴對話紀錄與你匯入的外部 AI 對話存檔。',
            '如果你選擇在「設定」中輸入 AI API 金鑰或遠端同步權杖，這些憑證會保存在你瀏覽器的本機資料庫中，以便在你觸發連線時發送請求。本應用不設使用者帳號，也不含廣告追蹤器或內建行為分析。',
          ],
        },
        {
          heading: '2. 本機儲存、工作區隔離與安全邊界',
          paragraphs: [
            '你的創作內容預設儲存在本機。工作區內容與應用程式紀錄存放於目前瀏覽器的 IndexedDB（messy-inspiration-db），輕量介面偏好（例如語言、主題與工作區模式）存放於 Local Storage，離線應用程式外殼則存放於 Service Worker Cache API。',
            '「零散空間」、「創意畫布」與「創意預覽」依設計維持為三個彼此區隔的工作區。在「創意預覽」中，多個預覽與時間線（例如本篇 Canon 與 IF 時間線／AU／Paro／分支構想）預設彼此獨立隔離——編輯分支或 IF／AU 版本絕不會改動本篇內容，除非你明確將特定條目標記為跨預覽共享。系統內建的佈局與元素預設隨應用程式提供，而你儲存的個人範本預設僅私密保留於本機裝置，不會自動同步或上傳。',
            '應用程式不會對瀏覽器儲存進行加密，瀏覽器儲存亦非永久備份。同瀏覽器環境下執行的惡意腳本或未經授權存取你裝置的人員，仍有可能讀取本機儲存的資料。',
          ],
        },
        {
          heading: '3. 何時會產生網路請求或資料傳輸',
          paragraphs: [
            '預設情況下，Messy Inspiration 不會將你的創作內容上傳至開發者伺服器或外部資料庫。正常連網瀏覽時仍可能載入外部網頁資源；而你的工作區內容只會在你設定並主動使用以下可選連線功能時離開裝置：',
          ],
          bullets: [
            '可選外部 AI 連線（僅限 AI 模式）：僅當你設定端點並主動觸發 AI 功能時，外部 AI 供應商才會收到相關資訊，且僅傳送你所選取與觸發的特定提示詞、對話脈絡或已授權文字節錄（不含二進位附件）。模擬夥伴回覆與無 AI（Anti-AI）模式不會發送任何 AI API 請求。',
            '可選遠端同步（預設關閉）：僅當你在「設定 → 資料管理」填入自訂同步伺服器 URL 並啟用同步時才會運作。啟用後會傳送支援的工作區文字紀錄與中繼資料（零散空間、空間條目、創意畫布、創意預覽、夥伴對話、外部 AI 存檔與 AI 摘要），而私人本機個人範本、已儲存的 AI API 金鑰與二進位媒體檔案（圖片與檔案附件）會被排除並僅留存本機。',
            '來源網址檢查：當你在「來源與參考追蹤」手動點擊檢查來源網址時，瀏覽器可能會對該外部網站發送請求。',
            'Google Fonts：在連網使用並載入外部託管的字型時，Google Fonts 可能會收到樣式表與字型檔案請求。',
          ],
        },
        {
          heading: '4. 第三方服務與託管基礎設施',
          paragraphs: [
            '若你連接外部 AI 供應商或自訂同步伺服器，傳送給該服務商的資料將受該第三方自身的隱私政策與資料保留做法規範，而非由 Messy Inspiration 控制。',
            '此外，託管基礎設施或內容傳遞網路（CDN）可能會收集標準 HTTP 連線日誌（如 IP 位址、時間戳記與瀏覽器 User-Agent），實際情況依所使用的託管供應商而定。',
          ],
        },
        {
          heading: '5. 管理、匯出與刪除資料',
          paragraphs: [
            '你可隨時在「設定 → 資料管理」匯出完整或選取的備份（ZIP、JSON、TXT），或匯出已清除來源關聯與媒體二進位檔的乾淨 JSON 範本檔。ZIP 與 JSON 匯出皆會排除已儲存的 AI API 金鑰（TXT 則僅匯出純文字而不含憑證）。保留定期的個人獨立備份仍屬你自身的責任。',
            '刪除單個零散空間、創意畫布、創意預覽、個人範本或重置範例資料會移除或替換應用程式 IndexedDB 儲存區中的該等紀錄；而 Local Storage 中的瀏覽器層級偏好設定或 Service Worker Cache API 中的離線外殼檔案，則會保留至你透過瀏覽器控制項目清除網站資料為止。',
          ],
        },
        {
          heading: '6. 適用範圍與資訊性質',
          paragraphs: [
            '不同國家與地區的使用者都可能開啟此應用程式。本說明未宣稱已取得 GDPR、UK GDPR、CCPA 或其他法定合規認證，僅作為實務性的資訊草稿提供。維護資訊請見下方「關於本專案」。',
          ],
        },
      ],
    },
    terms: {
      id: 'terms',
      title: '使用條款（Terms of Use）',
      subtitle: '以平實語言說明獨立創作工具的預期用途、內容歸屬與合理的責任邊界。',
      sections: [
        {
          heading: '1. 性質與預期用途',
          paragraphs: [
            'Messy Inspiration 是一款由獨立創作者維護的輕量級、本地優先個人工作區，用於記錄零散筆記、視覺畫布、構想預覽、版本快照、參考資料追蹤與手動創作日誌。你可自由選擇使用 AI 模式或無 AI（Anti-AI）模式。',
          ],
        },
        {
          heading: '2. 原創內容與匯入內容之所有權',
          paragraphs: [
            '你保留在 Messy Inspiration 建立之原創創作材料的所有權，以及依適用法律屬於你的任何智慧財產權。Messy Inspiration 對你的內容不主張任何所有權、發布授權或 AI 訓練權利。',
            '匯入的第三方內容（例如外部圖片、文字、對話紀錄或參考資料）仍受其各自權利人之權利與條款規範。你須負責確認自己具備使用或分享匯入材料的權限。',
          ],
        },
        {
          heading: '3. 使用者對內容與來源之責任',
          paragraphs: [
            '你須對自己儲存、匯入或傳送至第三方 AI 或同步服務的材料負責，包括確認你具備使用該材料的權限。',
            '「來源與參考追蹤」中的著作權、許可、商業使用與標註欄位屬於個人整理筆記——可記錄不確定性，並不構成法律判定。',
          ],
        },
        {
          heading: '4. 技術限制與備份責任',
          paragraphs: [
            '本應用程式依「現況」與合理盡力原則提供。瀏覽器儲存配額、離線環境、外部網址的跨網域限制（CORS），或第三方 AI／同步服務中斷，均可能限制或影響部分功能運作。為重要作品保留獨立備份仍屬你自身的責任。',
          ],
        },
        {
          heading: '5. 合理的責任限制',
          paragraphs: [
            '在適用法律允許的範圍內，獨立創作者不對因清除瀏覽器資料、裝置故障、未保留備份，或因你自行選擇連接的第三方 AI 與同步服務所導致的資料遺失承擔責任。本條款無意排除依法不得拋棄的權利，亦不宣稱保證法律保護或法定合規。',
          ],
        },
        {
          heading: '6. 更新與專案資訊',
          paragraphs: [
            '這些資訊性草稿條款可能會隨應用程式演進而更新。維護資訊列於下方「關於本專案」。',
          ],
        },
      ],
    },
    data_backup: {
      id: 'data_backup',
      title: '資料與備份說明（Data & Backup Notice）',
      subtitle: '了解瀏覽器本機儲存與網站來源（Origin）的運作方式，並妥善保護你的創作成果。',
      sections: [
        {
          heading: '1. 本機儲存如何運作',
          paragraphs: [
            '你的筆記、畫布、儲存在本機的圖片、版本快照、參考資料與日誌存放在瀏覽器的 IndexedDB（messy-inspiration-db）中。偏好設定儲存在 Local Storage，離線應用程式外殼透過 Service Worker Cache API 快取，使核心與 Anti-AI 功能在離線時也能繼續運作。',
          ],
        },
        {
          heading: '2. 瀏覽器來源（Origin）與資料遺失情境',
          paragraphs: [
            '網站的瀏覽器儲存空間與其精確的「來源（Origin）」相關聯，包含通訊協定／架構（protocol/scheme）、主機／網域（host/domain）與連接埠（port）（例如 https://example.com）。不同的網域、子網域、通訊協定或連接埠通常擁有彼此獨立的瀏覽器儲存空間；同一來源下的不同路徑通常共用同一份瀏覽器儲存空間。不同的瀏覽器以及不同的瀏覽器設定檔（Profile）也可能擁有各自獨立的儲存空間。',
          ],
          bullets: [
            '清除瀏覽器網站資料或儲存空間可能會刪除 IndexedDB 紀錄與儲存在本機的圖片。解除安裝瀏覽器或刪除其使用者設定檔亦可能移除本機儲存的應用程式資料，實際情況視瀏覽器與裝置而定。',
            '在無痕／私密瀏覽視窗中建立的資料，通常會在私密工作階段關閉後被清除。',
            '更換裝置、更換瀏覽器、切換瀏覽器設定檔，或從不同的來源（Origin）開啟應用程式，不會自動轉移本機資料。',
            '裝置故障或嚴重的儲存空間壓力（瀏覽器自動清理回收空間）可能會移除本機儲存的資料。',
          ],
        },
        {
          heading: '3. 如何備份與恢復',
          paragraphs: [
            '切勿將單一裝置上的瀏覽器儲存視為永久封存。請定期匯出備份：',
          ],
          bullets: [
            '完整或分類 ZIP 備份：前往「設定 → 資料管理 → 匯出」選擇 ZIP，可同時保存零散空間、創意畫布、創意預覽、私人個人範本，以及儲存在本機的圖片、附件、版本快照、參考資料與日誌（為安全起見，匯出檔會略過已儲存的 AI API 金鑰）。',
            '乾淨範本分享：若要在不含個人筆記或來源關聯的情況下重用或分享畫布／預覽結構，可從個人範本面板直接匯出乾淨的 JSON 範本檔。',
            '跨瀏覽器、裝置或來源搬遷：在目前瀏覽器匯出 ZIP 備份後，於另一款瀏覽器、裝置或來源透過「匯入」（合併或覆蓋）恢復。',
            '瀏覽器持久儲存權限：在支援的瀏覽器中，於「資料管理」點擊「申請瀏覽器永久儲存權限」可降低瀏覽器自動回收空間的風險，但仍無法取代備份。',
          ],
        },
      ],
    },
  },
};

/**
 * Simplified Chinese translation of the English informational draft.
 */
const NOTICES_ZH_CN: LegalNoticeBundle = {
  draftBannerTitle: '信息性草稿说明（翻译版本）',
  draftBannerBody:
    'Messy Inspiration 是一个由独立创作者开发的轻量创作工作区。以下内容为英文参考说明草稿的简体中文翻译，基于当前应用的实际运作方式以平实语言撰写，仅供透明了解与参考，并非经独立法律审阅的正式法律文件，也不构成法律意见或合规认证。',
  aboutProjectTitle: '关于本项目',
  aboutProjectItems: [
    { label: '维护者', value: '独立创作者' },
    { label: '最後更新', value: '2026-12-10' },
  ],
  welcome: {
    badge: '本地优先创作空间 · 快速概览',
    title: '欢迎使用 Messy Inspiration',
    intro:
      'Messy Inspiration 是一个轻量、可离线使用的个人创作工作区。你的创作材料默认保存在自己的浏览器和设备上，无需注册账号，也不会强制上传至云端。',
    points: [
      {
        title: '数据默认留在本地',
        desc: '笔记、画布、图片、版本快照与日志储存在浏览器的 IndexedDB（messy-inspiration-db），偏好设置存于 Local Storage，离线应用外壳缓存于 Service Worker Cache API。浏览器存储并非永久文件归档，也不是加密保险库。',
      },
      {
        title: 'AI 功能完全可选',
        desc: '你可随时在“设置 → 工作区体验”切换 AI 模式或无 AI（Anti-AI）模式。无 AI 模式不会发送任何 AI API 请求；AI 模式下，仅在你自行配置并触发连接时才会发送提示词或所选内容。',
      },
      {
        title: '请定期保留个人备份',
        desc: '清除站点数据、关闭无痕／隐私浏览窗口、更换浏览器或设备、从不同的网站地址（域名或来源 Origin）打开应用，或遇到浏览器清理／存储空间回收时，本地数据可能会丢失。请定期在“设置 → 数据管理”导出 ZIP 备份。',
      },
    ],
    updateNoticeNote:
      '工作区说明文件已更新。你可以先查看下方要点，或随时前往“设置 → 关于与声明”阅读完整内容。',
    readDocsHint: '前往“设置 → 关于与声明”阅读完整文件（无需勾选“全部同意”）：',
    acknowledgeBtn: '我已了解，进入工作区',
    remindLaterBtn: '关闭',
  },
  consent: {
    externalAiTitle: '外部 AI 连接数据传输确认',
    externalAiDesc:
      '此连接将从你的浏览器直接发送提示词、近期伙伴对话上下文、授权读取的存档片段或所选来源文本至你输入的外部端点，并受该服务提供方自身的隐私与保留政策约束。',
    externalAiCheckbox:
      '我了解使用此外部 AI 端点时，所选内容会离开我的设备并发送至上述服务提供方。',
    externalAiRequiredHint:
      '保存或测试非本地（非 localhost）外部 AI 端点前，请先勾选上方的数据传输确认。',
    remoteSyncTitle: '远程同步端点传输确认',
    remoteSyncDesc:
      '启用自定义远程同步后，支持的工作区文本记录与元数据（不含二进制图片／附件与仅存本地的 AI API 密钥）将发送至你设置的同步服务器 URL。',
    remoteSyncCheckbox:
      '我了解启用同步后，本地工作区数据将发送至我自行配置的远程服务器。',
    remoteSyncRequiredHint: '启用外部同步端点前，请先勾选上方的传输确认。',
    consentRecordedLabel: (d) => `已于 ${d} 确认外传说明`,
  },
  docs: {
    privacy: {
      id: 'privacy',
      title: '隐私说明（Privacy Notice）',
      subtitle: '以平实语言说明应用处理哪些信息、数据存放在何处，以及何时会离开你的设备。',
      sections: [
        {
          heading: '1. 應用程式處理哪些資訊',
          paragraphs: [
            'Messy Inspiration 僅處理你在各自獨立的工作區內主動建立、貼上或匯入的創作內容與設定，包括：多個零散空間（筆記與附件）、創意畫布（含內建元素預設與僅存本機的個人範本）、多個創意預覽（含本篇與彼此隔離的 IF／AU／分支版本）、創意版本快照、來源與參考追蹤紀錄（含儲存在本機的圖片與權利備註）、手動創作歷程日誌，以及（在 AI 模式下）夥伴對話紀錄與你匯入的外部 AI 對話存檔。',
            '如果你選擇在「設定」中輸入 AI API 金鑰或遠端同步權杖，這些憑證會保存在你瀏覽器的本機資料庫中，以便在你觸發連線時發送請求。本應用不設使用者帳號，也不含廣告追蹤器或內建行為分析。',
          ],
        },
        {
          heading: '2. 本機儲存、工作區隔離與安全邊界',
          paragraphs: [
            '你的創作內容預設儲存在本機。工作區內容與應用程式紀錄存放於目前瀏覽器的 IndexedDB（messy-inspiration-db），輕量介面偏好（例如語言、主題與工作區模式）存放於 Local Storage，離線應用程式外殼則存放於 Service Worker Cache API。',
            '「零散空間」、「創意畫布」與「創意預覽」依設計維持為三個彼此區隔的工作區。在「創意預覽」中，多個預覽與時間線（例如本篇 Canon 與 IF 時間線／AU／Paro／分支構想）預設彼此獨立隔離——編輯分支或 IF／AU 版本絕不會改動本篇內容，除非你明確將特定條目標記為跨預覽共享。系統內建的佈局與元素預設隨應用程式提供，而你儲存的個人範本預設僅私密保留於本機裝置，不會自動同步或上傳。',
            '應用程式不會對瀏覽器儲存進行加密，瀏覽器儲存亦非永久備份。同瀏覽器環境下執行的惡意腳本或未經授權存取你裝置的人員，仍有可能讀取本機儲存的資料。',
          ],
        },
        {
          heading: '3. 何時會產生網路請求或資料傳輸',
          paragraphs: [
            '預設情況下，Messy Inspiration 不會將你的創作內容上傳至開發者伺服器或外部資料庫。正常連網瀏覽時仍可能載入外部網頁資源；而你的工作區內容只會在你設定並主動使用以下可選連線功能時離開裝置：',
          ],
          bullets: [
            '可選外部 AI 連線（僅限 AI 模式）：僅當你設定端點並主動觸發 AI 功能時，外部 AI 供應商才會收到相關資訊，且僅傳送你所選取與觸發的特定提示詞、對話脈絡或已授權文字節錄（不含二進位附件）。模擬夥伴回覆與無 AI（Anti-AI）模式不會發送任何 AI API 請求。',
            '可選遠端同步（預設關閉）：僅當你在「設定 → 資料管理」填入自訂同步伺服器 URL 並啟用同步時才會運作。啟用後會傳送支援的工作區文字紀錄與中繼資料（零散空間、空間條目、創意畫布、創意預覽、夥伴對話、外部 AI 存檔與 AI 摘要），而私人本機個人範本、已儲存的 AI API 金鑰與二進位媒體檔案（圖片與檔案附件）會被排除並僅留存本機。',
            '來源網址檢查：當你在「來源與參考追蹤」手動點擊檢查來源網址時，瀏覽器可能會對該外部網站發送請求。',
            'Google Fonts：在連網使用並載入外部託管的字型時，Google Fonts 可能會收到樣式表與字型檔案請求。',
          ],
        },
        {
          heading: '4. 第三方服務與託管基礎設施',
          paragraphs: [
            '若你連接外部 AI 供應商或自訂同步伺服器，傳送給該服務商的資料將受該第三方自身的隱私政策與資料保留做法規範，而非由 Messy Inspiration 控制。',
            '此外，託管基礎設施或內容傳遞網路（CDN）可能會收集標準 HTTP 連線日誌（如 IP 位址、時間戳記與瀏覽器 User-Agent），實際情況依所使用的託管供應商而定。',
          ],
        },
        {
          heading: '5. 管理、匯出與刪除資料',
          paragraphs: [
            '你可隨時在「設定 → 資料管理」匯出完整或選取的備份（ZIP、JSON、TXT），或匯出已清除來源關聯與媒體二進位檔的乾淨 JSON 範本檔。ZIP 與 JSON 匯出皆會排除已儲存的 AI API 金鑰（TXT 則僅匯出純文字而不含憑證）。保留定期的個人獨立備份仍屬你自身的責任。',
            '刪除單個零散空間、創意畫布、創意預覽、個人範本或重置範例資料會移除或替換應用程式 IndexedDB 儲存區中的該等紀錄；而 Local Storage 中的瀏覽器層級偏好設定或 Service Worker Cache API 中的離線外殼檔案，則會保留至你透過瀏覽器控制項目清除網站資料為止。',
          ],
        },
        {
          heading: '6. 适用范围与信息性质',
          paragraphs: [
            '不同国家与地区的用户都可能打开此应用。本说明未宣称通过 GDPR、UK GDPR、CCPA 或其他法定合规认证，仅作为实用性的信息草稿提供。维护信息请见下方“关于本项目”。',
          ],
        },
      ],
    },
    terms: {
      id: 'terms',
      title: '使用条款（Terms of Use）',
      subtitle: '以平实语言说明独立创作工具的预期用途、内容归属与合理的责任边界。',
      sections: [
        {
          heading: '1. 性质与预期用途',
          paragraphs: [
            'Messy Inspiration 是一款由独立创作者维护的轻量级、本地优先个人工作区，用于记录零散笔记、视觉画布、构想预览、版本快照、参考资料追踪与手动创作日志。你可以自由选择使用 AI 模式或无 AI（Anti-AI）模式。',
          ],
        },
        {
          heading: '2. 原创内容与导入内容的所有权',
          paragraphs: [
            '你保留在 Messy Inspiration 创建的原创创作材料的所有权，以及依适用法律属于你的任何知识产权。Messy Inspiration 对你的内容不主张任何所有权、发布许可或 AI 训练权利。',
            '导入的第三方内容（例如外部图片、文本、对话记录或参考资料）仍受其各自权利人的权利与条款约束。你有责任确保自己具备使用或分享导入材料的权限。',
          ],
        },
        {
          heading: '3. 用户对内容与来源的责任',
          paragraphs: [
            '你应对自己存储、导入或发送给第三方 AI 或同步服务的资料负责，包括确认你具备使用该资料的权限。',
            '“来源与参考追踪”中的版权、许可、商业使用与署名字段属于个人整理笔记——可用于记录不确定性，不构成法律判定。',
          ],
        },
        {
          heading: '4. 技术限制与备份责任',
          paragraphs: [
            '本应用按“现状”与合理尽力原则提供。浏览器存储配额、离线状态、外部网址的跨域限制（CORS），或第三方 AI／同步服务中断，都可能限制或影响部分功能。为重要作品保留独立备份仍由你自己负责。',
          ],
        },
        {
          heading: '5. 合理的责任限制',
          paragraphs: [
            '在适用法律允许的范围内，独立创作者不对因清除浏览器数据、设备故障、未保留备份，或因你自行选择连接的第三方 AI 与同步服务导致的数据丢失承担责任。本条款无意排除依法不能放弃的权利，也不宣称保证法律保护或法定合规。',
          ],
        },
        {
          heading: '6. 更新与项目信息',
          paragraphs: [
            '这些信息性草稿条款可能会随应用演进而更新。维护信息列于下方“关于本项目”。',
          ],
        },
      ],
    },
    data_backup: {
      id: 'data_backup',
      title: '数据与备份说明（Data & Backup Notice）',
      subtitle: '了解浏览器本地存储与网站来源（Origin）的工作方式，并妥善保护你的创作成果。',
      sections: [
        {
          heading: '1. 本地存储如何工作',
          paragraphs: [
            '你的笔记、画布、储存在本地的图片、版本快照、参考资料与日志存放在浏览器的 IndexedDB（messy-inspiration-db）中。偏好设置保存在 Local Storage，离线应用外壳通过 Service Worker Cache API 缓存，使核心与 Anti-AI 功能在离线时也能继续使用。',
          ],
        },
        {
          heading: '2. 浏览器来源（Origin）与数据丢失场景',
          paragraphs: [
            '网站的浏览器存储与其精确的“来源（Origin）”关联，由协议／方案（protocol/scheme）、主机／域名（host/domain）和端口（port）组成（例如 https://example.com）。不同的域名、子域名、协议或端口通常拥有各自独立的浏览器存储空间；同一来源下的不同路径通常共享同一份浏览器存储空间。不同的浏览器以及不同的浏览器配置文件（Profile）也可能拥有各自独立的存储空间。',
          ],
          bullets: [
            '清除浏览器站点数据或存储空间可能会删除 IndexedDB 记录与储存在本地的图片。卸载浏览器或删除其用户配置文件也可能移除本地存储的应用数据，具体取决于浏览器与设备。',
            '在无痕／隐私浏览窗口中创建的数据，通常会在隐私会话关闭后被清除。',
            '更换设备、更换浏览器、切换浏览器配置文件，或从不同的来源（Origin）打开应用，不会自动迁移本地数据。',
            '设备故障或严重的存储空间压力（浏览器自动回收存储空间）可能会移除本地存储的数据。',
          ],
        },
        {
          heading: '3. 如何备份与恢复',
          paragraphs: [
            '请勿将单一设备上的浏览器存储视为永久归档。请定期导出备份：',
          ],
          bullets: [
            '完整或分類 ZIP 備份：前往「設定 → 資料管理 → 匯出」選擇 ZIP，可同時保存零散空間、創意畫布、創意預覽、私人個人範本，以及儲存在本機的圖片、附件、版本快照、參考資料與日誌（為安全起見，匯出檔會略過已儲存的 AI API 金鑰）。',
            '乾淨範本分享：若要在不含個人筆記或來源關聯的情況下重用或分享畫布／預覽結構，可從個人範本面板直接匯出乾淨的 JSON 範本檔。',
            '跨瀏覽器、裝置或來源搬遷：在目前瀏覽器匯出 ZIP 備份後，於另一款瀏覽器、裝置或來源透過「匯入」（合併或覆蓋）恢復。',
            '瀏覽器持久儲存權限：在支援的瀏覽器中，於「資料管理」點擊「申請瀏覽器持久儲存權限」可降低瀏覽器自動回收空間的風險，但仍無法取代備份。',
          ],
        },
      ],
    },
  },
};

/**
 * Japanese translation of the English informational draft.
 */
const NOTICES_JA: LegalNoticeBundle = {
  draftBannerTitle: '参考情報ドラフト（翻訳版）',
  draftBannerBody:
    'Messy Inspiration は独立した個人クリエイターによって制作されたワークスペースです。以下の文書は英語の参考用ドラフトを日本語に翻訳したものであり、現在の実装に基づく平易な説明です。独立した法的レビューを経た公式な法的文書や法的助言ではなく、特定の法令適合・認証を主張するものではありません。',
  aboutProjectTitle: 'このプロジェクトについて',
  aboutProjectItems: [
    { label: '開発・運営', value: '個人クリエイター（独立プロジェクト）' },
    { label: '最終更新日', value: '2026-12-10' },
  ],
  welcome: {
    badge: 'ローカルファースト創作スペース · クイック概要',
    title: 'Messy Inspiration へようこそ',
    intro:
      'Messy Inspiration は軽量でオフライン対応の個人向け創作ワークスペースです。制作データは初期設定でお使いのブラウザと端末内に保存され、アカウント登録や強制的なクラウド保存はありません。',
    points: [
      {
        title: 'データは原則ローカル保存',
        desc: 'メモ、キャンバス、画像、履歴スナップショット、日誌はブラウザの IndexedDB（messy-inspiration-db）に、設定は Local Storage に、オフライン用シェルは Service Worker Cache API に保存されます。ブラウザ保存は恒久的なファイルアーカイブや暗号化金庫ではありません。',
      },
      {
        title: 'AI 機能は完全に任意',
        desc: '「設定 → ワークスペース体験」からいつでも AI モードと Anti-AI モードを切り替えられます。Anti-AI モードでは AI API リクエストを一切送信しません。AI モードでも、自分で設定して実行したときにのみプロンプトや選択内容が送信されます。',
      },
      {
        title: '定期的なバックアップを保管してください',
        desc: 'サイトデータの消去、シークレット／プライベートウィンドウを閉じる操作、ブラウザや端末の変更、異なるサイトアドレス（ドメインまたはオリジン Origin）からのアクセス、容量逼迫による削除などでローカルデータは失われる可能性があります。「設定 → データ管理」から定期的に ZIP バックアップを書き出してください。',
      },
    ],
    updateNoticeNote:
      'ワークスペースのご案内が更新されました。下の要点を確認するか、「設定 → アプリ情報とご案内」で各文書の全文をお読みいただけます。',
    readDocsHint:
      '「設定 → アプリ情報とご案内」で全文を読む（一括同意チェックは不要です）：',
    acknowledgeBtn: '理解してワークスペースへ',
    remindLaterBtn: '閉じる',
  },
  consent: {
    externalAiTitle: '外部 AI へのデータ送信確認',
    externalAiDesc:
      'この接続を使用すると、入力したプロンプト、直近のバディ会話文脈、許可されたアーカイブ抜粋、または選択したソーステキストがブラウザから指定した外部エンドポイントへ直接送信され、提供元のプライバシーポリシーと保持方針が適用されます。',
    externalAiCheckbox:
      'この外部 AI エンドポイントを利用する際、選択した内容が端末から上記のサービス提供者へ送信されることを理解しました。',
    externalAiRequiredHint:
      'ローカル（localhost）以外の外部 AI エンドポイントを保存・テストする前に、上の送信確認にチェックを入れてください。',
    remoteSyncTitle: 'リモート同期送信の確認',
    remoteSyncDesc:
      'カスタムリモート同期を有効にすると、対応するワークスペースのテキスト記録とメタデータ（バイナリ画像／添付ファイルやローカル専用の AI API キーを除く）が設定した同期サーバー URL へ送信されます。',
    remoteSyncCheckbox:
      '同期を有効にすると、ローカルのワークスペース記録が自分で設定したリモートサーバーへ送信されることを理解しました。',
    remoteSyncRequiredHint:
      '外部同期エンドポイントを有効にする前に、上の送信確認にチェックを入れてください。',
    consentRecordedLabel: (d) => `${d} に送信確認済み`,
  },
  docs: {
    privacy: {
      id: 'privacy',
      title: 'プライバシーに関するお知らせ（Privacy Notice）',
      subtitle:
        '取り扱う情報、保存場所、およびデータが端末外へ送信される条件を平易に説明します。',
      sections: [
        {
          heading: '1. アプリが取り扱う情報',
          paragraphs: [
            'Messy Inspiration は、ユーザーがそれぞれ独立したワークスペース内で作成・貼り付け・インポートした創作データと設定（複数の散らばったスペースのメモや添付ファイル、クリエイティブキャンバス、組み込み要素プリセットおよびローカル専用の個人テンプレート、複数のクリエイティブプレビュー（本編および独立した IF／AU／分岐案）、バージョン履歴、出典・権利トラッカー記録、手動創作プロセス日誌、および AI モード時のバディ会話・外部 AI アーカイブ）のみを取り扱います。',
            '設定画面で任意の AI API キーやリモート同期トークンを入力した場合、実行時にブラウザから送信できるようブラウザ内のローカルデータベースに保存されます。ユーザーアカウント、広告トラッカー、組み込みの解析ツールはありません。',
          ],
        },
        {
          heading: '2. ローカル保存・ワークスペース分離・セキュリティ上の境界',
          paragraphs: [
            '制作データは原則ローカルに保存されます。ワークスペースのコンテンツとアプリ記録はブラウザの IndexedDB（messy-inspiration-db）に、軽量な設定（言語・テーマ・モードなど）は Local Storage に、オフライン用アプリシェルは Service Worker Cache API に保存されます。',
            '「散らばったスペース」「クリエイティブキャンバス」「クリエイティブプレビュー」は設計上それぞれ独立したワークスペースです。クリエイティブプレビュー内の複数のタイムラインや分岐（本編 Canon と IF タイムライン／AU／パロディ等）は既定で分離されており、項目を明示的に共有設定しない限り IF／AU の編集が本編を変更することはありません。組み込みプリセットはアプリに同梱されており、ユーザーが保存した個人テンプレートは書き出しを選ばない限り端末内のみに非公開で保存されます。',
            'ブラウザのストレージはアプリ側で暗号化されておらず、恒久的なバックアップでもありません。同一ブラウザコンテキストで悪意あるスクリプトが実行された場合や端末への不正アクセスがあった場合、ローカルに保存されたデータが読み取られる可能性があります。',
          ],
        },
        {
          heading: '3. ネットワーク通信・データ送信が発生する場合',
          paragraphs: [
            '初期設定では、制作データを開発者のサーバーや外部データベースへアップロードすることはありません。通常のオンライン閲覧時には外部ウェブサイトリソースの読み込みが発生することがありますが、ワークスペースの内容が端末外へ送信されるのは、以下の任意機能をユーザーが設定して明示的に使用した場合のみです：',
          ],
          bullets: [
            '任意の外部 AI 接続（AI モードのみ）：エンドポイントを設定して AI 機能を明示的に実行した場合にのみ、外部 AI プロバイダへ情報が送信され、選択・送信したプロンプトや許可済みテキスト抜粋のみが送信されます（バイナリ添付を除く）。シミュレーション応答および Anti-AI モードでは AI API リクエストを一切行いません。',
            '任意のリモート同期（初期設定は無効）：「設定 → データ管理」でカスタム同期サーバー URL を入力し有効にした場合のみ動作します。有効時は対応するワークスペースのテキスト記録とメタデータ（スペース、キャンバス項目、キャンバス、プレビュー、バディ会話、外部 AI アーカイブ、AI 要約）が送信され、プライベート個人テンプレート、保存済み AI API キー、およびバイナリメディア（画像やファイル添付）は除外されローカルのみに留まります。',
            '出典 URL の確認：出典・権利トラッカーで出典 URL の確認を手動クリックした際、ブラウザからその外部ウェブサイトへリクエストを送信する場合があります。',
            'Google Fonts：オンライン利用時に外部ホストされたフォントを読み込む際、スタイルシートやフォントファイルのリクエストが Google Fonts へ送信される場合があります。',
          ],
        },
        {
          heading: '4. 第三者プロバイダとホスティング基盤',
          paragraphs: [
            '外部 AI プロバイダや独自同期サーバーを接続した場合、送信されたデータは Messy Inspiration ではなく、その第三者自身のプライバシーポリシーおよび保持方針に従って処理されます。',
            'また、実際のホスティング事業者によっては、ホスティング基盤やコンテンツ配信ネットワーク（CDN）が標準的な HTTP アクセスログ（IP アドレス、アクセス日時、ブラウザのユーザーエージェント等）を収集する場合があります。',
          ],
        },
        {
          heading: '5. データの管理・エクスポート・削除',
          paragraphs: [
            '「設定 → データ管理」からいつでも全体または選択したバックアップ（ZIP、JSON、TXT）を書き出せるほか、元データへのリンクやバイナリを除いたクリーンな JSON テンプレートを書き出せます。ZIP および JSON エクスポートからは保存済みの AI API キーが除外されます（TXT 形式は認証情報を含まないテキストのみを書き出します）。独立したバックアップの保管はユーザー自身の責任となります。',
            '個別のスペース・キャンバス・プレビュー・個人テンプレートの削除やサンプルデータのリセットを行うとアプリの IndexedDB ストア内の記録が削除または置き換えられますが、Local Storage のブラウザ設定や Service Worker Cache API のオフラインシェルファイルは、ブラウザのサイトデータ消去操作を行うまで残ります。',
          ],
        },
        {
          heading: '6. 適用範囲と参考文書としての性質',
          paragraphs: [
            '本アプリはさまざまな国や地域から利用される可能性があります。本文書は GDPR、UK GDPR、CCPA その他の法令適合・認証を主張するものではなく、実用的な参考ドラフトとして提供されています。運営情報は下の「このプロジェクトについて」をご参照ください。',
          ],
        },
      ],
    },
    terms: {
      id: 'terms',
      title: '利用規約（Terms of Use）',
      subtitle:
        '個人開発ツールとしての利用目的、コンテンツの帰属、および現実的な責任範囲を平易に説明します。',
      sections: [
        {
          heading: '1. 性質と利用目的',
          paragraphs: [
            'Messy Inspiration は、個人クリエイターが維持管理する軽量・ローカルファーストの創作ワークスペースであり、メモ整理、視覚キャンバス、構想プレビュー、バージョン履歴、出典追跡、手動の制作日誌に利用できます。AI モードと Anti-AI モードを自由に選べます。',
          ],
        },
        {
          heading: '2. オリジナルおよびインポートコンテンツの権利帰属',
          paragraphs: [
            'あなたが Messy Inspiration で作成したオリジナルの創作素材の所有権、および適用法に基づきあなたに帰属する知的財産権は、引き続きあなたに留保されます。Messy Inspiration があなたのコンテンツに対して所有権、公開ライセンス、または AI 学習利用権を主張することはありません。',
            '外部の画像、文章、会話記録、参考資料などのインポートされた第三者コンテンツについては、それぞれの権利者が保有する権利および規約が引き続き適用されます。インポートした素材を使用または共有する権限があることを確認するのはユーザー自身の責任となります。',
          ],
        },
        {
          heading: '3. コンテンツおよび出典に関するユーザーの責任',
          paragraphs: [
            '保存、インポート、または外部の AI／同期サービスへ送信する素材について、利用権限を有しているかを含めユーザー自身が責任を負います。',
            '出典・権利トラッカーの著作権、利用許可、商用利用、帰属表示の各欄は個人的な整理メモ（不確かさの記録を含む）であり、法的判定ではありません。',
          ],
        },
        {
          heading: '4. 技術的制約とバックアップ',
          paragraphs: [
            '本アプリは「現状有姿」かつ合理的な努力の範囲で提供されます。ブラウザ容量制限、オフライン環境、外部 URL の CORS 制限、第三者サービスの障害などにより一部機能が制限または中断する場合があります。大切な作品の独立したバックアップを保管することはユーザー自身の責任となります。',
          ],
        },
        {
          heading: '5. 合理的な責任の制限',
          paragraphs: [
            '適用法で認められる範囲において、ブラウザデータの消去、端末の故障、バックアップ不足、またはユーザーが接続した第三者の AI／同期サービスに起因するデータ損失について、個人開発者は責任を負いません。本規約は法的に放棄できない権利を排除するものではなく、法的保護や法令適合を保証すると主張するものでもありません。',
          ],
        },
        {
          heading: '6. 更新とプロジェクト情報',
          paragraphs: [
            'この参考ドラフト規約はアプリの更新に応じて改訂される場合があります。運営情報は下の「このプロジェクトについて」に記載されています。',
          ],
        },
      ],
    },
    data_backup: {
      id: 'data_backup',
      title: 'データとバックアップのご案内（Data & Backup Notice）',
      subtitle:
        'ブラウザのローカル保存とサイトオリジン（Origin）の仕様を理解し、作品を安全に保護する方法をご案内します。',
      sections: [
        {
          heading: '1. ローカル保存の仕組み',
          paragraphs: [
            'メモ、キャンバス、ローカルに保存された画像、スナップショット、出典資料、日誌はお使いのブラウザの IndexedDB（messy-inspiration-db）に保存されます。設定は Local Storage に、オフライン用アプリシェルは Service Worker Cache API にキャッシュされるため、オフラインでも主要機能と Anti-AI 機能を利用できます。',
          ],
        },
        {
          heading: '2. ブラウザのオリジン（Origin）とデータが失われる場合',
          paragraphs: [
            'ウェブサイトのブラウザ保存領域は、プロトコル／スキーム、ホスト／ドメイン、ポートの組み合わせで構成される正確な「オリジン（Origin）」（例：https://example.com）に関連付けられます。異なるドメイン、サブドメイン、プロトコル、またはポートでは原則として別々のブラウザ保存領域となり、同じオリジン配下の異なるパスでは原則として同じブラウザ保存領域が共有されます。また、別のブラウザや別のブラウザプロファイルでも保存領域が分かれる場合があります。',
          ],
          bullets: [
            'ブラウザのサイトデータやストレージを消去すると、IndexedDB の記録やローカルに保存された画像が削除される場合があります。ブラウザのアンインストールやユーザープロファイルの削除によっても、ブラウザや端末によってはローカル保存のアプリデータが削除される場合があります。',
            'プライベート／シークレットブラウズで作成したデータは、通常プライベートセッションを閉じると破棄されます。',
            '端末・ブラウザ・プロファイルの変更、または異なるオリジンからアプリを開いた場合、ローカルデータは自動引き継ぎされません。',
            '端末の故障や容量不足（ブラウザによる自動データ削除）により、ローカル保存のデータが失われることがあります。',
          ],
        },
        {
          heading: '3. バックアップと復元の方法',
          paragraphs: [
            '単一端末のブラウザ保存領域を恒久的なアーカイブとみなさず、定期的にバックアップを書き出してください：',
          ],
          bullets: [
            '全体または選択 ZIP バックアップ：「設定 → データ管理 → エクスポート」から ZIP を選ぶと、スペース、キャンバス、プレビュー、プライベート個人テンプレートに加え、ローカル保存の画像、添付ファイル、バージョン履歴、出典、日誌をまとめて保存できます（安全のため保存済み AI API キーは除外されます）。',
            'クリーンなテンプレート共有：個人メモやリンクを含めずに構造だけを再利用・共有したい場合は、個人テンプレートパネルからクリーンな JSON テンプレートを書き出せます。',
            'ブラウザ・端末・オリジン間の移行：現在のブラウザで ZIP を書き出し、別のブラウザ・端末・オリジンで「インポート」（統合または置換）を実行します。',
            'ブラウザの永続ストレージ：対応環境ではデータ管理の「永続ストレージをリクエスト」をクリックすると自動削除リスクを下げられる場合がありますが、バックアップの代わりにはなりません。',
          ],
        },
      ],
    },
  },
};

/**
 * Korean translation of the English informational draft.
 */
const NOTICES_KO: LegalNoticeBundle = {
  draftBannerTitle: '정보 제공용 초안 안내(번역본)',
  draftBannerBody:
    'Messy Inspiration은 독립 창작자가 만든 개인 작업 공간입니다. 아래 문서는 영문 정보 제공용 초안을 한국어로 번역한 내용으로, 현재 앱의 실제 동작 방식을 쉬운 표현으로 설명합니다. 독립적인 법률 검토를 거친 공식 법률 문서나 법률 자문이 아니며 법적 인증을 주장하지 않습니다.',
  aboutProjectTitle: '프로젝트 정보',
  aboutProjectItems: [
    { label: '운영 및 관리', value: '독립 창작자' },
    { label: '최종 업데이트', value: '2026-12-10' },
  ],
  welcome: {
    badge: '로컬 우선 창작 공간 · 빠른 개요',
    title: 'Messy Inspiration에 오신 것을 환영합니다',
    intro:
      'Messy Inspiration은 가볍고 오프라인에서도 사용할 수 있는 개인 창작 작업 공간입니다. 창작 자료는 기본적으로 사용자의 브라우저와 기기에 저장되며, 필수 회원가입이나 강제 클라우드 업로드가 없습니다.',
    points: [
      {
        title: '기본적으로 로컬에 저장됨',
        desc: '메모, 캔버스, 이미지, 스냅샷, 저널은 브라우저의 IndexedDB(messy-inspiration-db)에, 환경 설정은 Local Storage에, 오프라인 앱 셸은 Service Worker Cache API에 저장됩니다. 브라우저 저장소는 영구 파일 보관함이나 암호화 금고가 아닙니다.',
      },
      {
        title: 'AI 기능은 완전히 선택 사항',
        desc: '설정 → 작업 공간 경험에서 언제든 AI 모드와 Anti-AI 모드를 전환할 수 있습니다. Anti-AI 모드는 어떠한 AI API 요청도 보내지 않으며, AI 모드에서도 사용자가 직접 연결 설정을 하고 실행할 때만 프롬프트나 선택한 내용이 전송됩니다.',
      },
      {
        title: '직접 백업을 보관하세요',
        desc: '사이트 데이터 삭제, 시크릿/프라이빗 창 닫기, 브라우저나 기기 변경, 다른 웹사이트 주소(도메인 또는 출처 Origin)로 접속, 저장 공간 회수 시 로컬 데이터가 사라질 수 있습니다. 설정 → 데이터 관리에서 정기적으로 ZIP 백업을 내보내세요.',
      },
    ],
    updateNoticeNote:
      '작업 공간 안내가 업데이트되었습니다. 아래 핵심 요약을 확인하거나 설정 → 정보 및 안내에서 전체 문서를 읽어 보세요.',
    readDocsHint:
      '설정 → 정보 및 안내에서 전체 문서 읽기(일괄 동의 체크가 필요하지 않습니다):',
    acknowledgeBtn: '확인하고 작업 시작하기',
    remindLaterBtn: '닫기',
  },
  consent: {
    externalAiTitle: '외부 AI 연결 데이터 전송 확인',
    externalAiDesc:
      '이 연결을 사용하면 입력한 프롬프트, 최근 버디 대화 맥락, 접근이 허용된 아카이브 발췌문 또는 선택한 소스 텍스트가 브라우저에서 입력한 외부 엔드포인트로 직접 전송되며, 해당 제공업체의 개인정보 및 보관 정책이 적용됩니다.',
    externalAiCheckbox:
      '이 외부 AI 엔드포인트를 사용할 때 선택한 내용이 기기 밖의 위 서비스 제공업체로 전송됨을 이해했습니다.',
    externalAiRequiredHint:
      '로컬(localhost) 외의 외부 AI 엔드포인트를 저장하거나 테스트하기 전에 위 전송 확인을 선택해 주세요.',
    remoteSyncTitle: '원격 동기화 전송 확인',
    remoteSyncDesc:
      '사용자 지정 원격 동기화를 활성화하면 지원되는 작업 공간 텍스트 기록과 메타데이터(바이너리 이미지/첨부 파일 및 로컬 전용 AI API 키 제외)가 설정한 동기화 서버 URL로 전송됩니다.',
    remoteSyncCheckbox:
      '동기화를 활성화하면 로컬 작업 공간 기록이 내가 설정한 원격 서버로 전송됨을 이해했습니다.',
    remoteSyncRequiredHint:
      '외부 동기화 엔드포인트를 활성화하기 전에 위 전송 확인을 선택해 주세요.',
    consentRecordedLabel: (d) => `${d}에 전송 안내 확인됨`,
  },
  docs: {
    privacy: {
      id: 'privacy',
      title: '개인정보 안내 (Privacy Notice)',
      subtitle:
        '앱이 다루는 정보, 저장 위치 및 데이터가 기기 밖으로 전송되는 시점을 쉽게 설명합니다.',
      sections: [
        {
          heading: '1. 애플리케이션이 다루는 정보',
          paragraphs: [
            'Messy Inspiration은 사용자가 분리된 각 작업 공간에서 직접 작성, 붙여넣기 또는 가져온 창작 자료와 설정(여러 자유 공간의 메모와 첨부 파일, 크리에이티브 캔버스, 기본 제공 요소 프리셋 및 로컬 전용 개인 템플릿, 여러 프리뷰 프로젝트(본편 및 분리된 IF/AU/분기 초안 포함), 버전 스냅샷, 출처 및 권리 추적 기록, 수동 창작 과정 저널, AI 모드의 버디 대화 및 외부 AI 아카이브)만 다룹니다.',
            '설정에서 AI API 키나 원격 동기화 토큰을 직접 입력한 경우, 실행 시 브라우저가 요청을 보낼 수 있도록 브라우저 로컬 데이터베이스에 저장됩니다. 사용자 계정, 광고 추적기 또는 내장 분석 도구는 없습니다.',
          ],
        },
        {
          heading: '2. 로컬 저장소, 작업 공간 분리 및 보안 경계',
          paragraphs: [
            '창작 자료는 기본적으로 로컬에 저장됩니다. 작업 공간 콘텐츠와 앱 기록은 브라우저의 IndexedDB(messy-inspiration-db)에, 가벼운 환경 설정(언어, 테마, 모드 등)은 Local Storage에, 오프라인 앱 셸은 Service Worker Cache API에 저장됩니다.',
            '자유 공간, 크리에이티브 캔버스, 크리에이티브 프리뷰는 설계상 서로 분리된 독립 작업 공간입니다. 크리에이티브 프리뷰 내 여러 프로젝트와 타임라인(예: 본편 Canon과 IF 타임라인/AU/패러디/분기 초안)은 기본적으로 격리되어 있어, 항목을 명시적으로 공유 상태로 지정하지 않는 한 IF/AU 편집이 본편을 변경하지 않습니다. 기본 제공 프리셋은 앱에 내장되어 있으며, 사용자가 저장한 개인 템플릿은 직접 내보내기를 선택하지 않는 한 기기 내부에만 비공개로 보관됩니다.',
            '브라우저 저장소는 앱에서 암호화하지 않으며 영구 백업이 아닙니다. 동일 브라우저 컨텍스트에서 악성 스크립트가 실행되거나 기기에 무단 접근이 발생하면 로컬에 저장된 데이터가 읽힐 수 있습니다.',
          ],
        },
        {
          heading: '3. 네트워크 요청 또는 데이터 전송이 발생하는 경우',
          paragraphs: [
            '기본적으로 Messy Inspiration은 창작 자료를 개발자 서버나 외부 데이터베이스로 업로드하지 않습니다. 일반적인 온라인 접속 시 외부 웹사이트 리소스를 불러올 수는 있으나, 작업 공간 콘텐츠가 기기 밖으로 전송되는 경우는 사용자가 선택 연결 기능을 설정하고 직접 실행할 때뿐입니다:',
          ],
          bullets: [
            '선택적 외부 AI 연결(AI 모드 전용): 엔드포인트를 설정하고 AI 기능을 직접 실행할 때만 외부 AI 제공업체로 정보가 전송되며, 사용자가 직접 선택해 실행한 프롬프트·맥락·허용된 텍스트 발췌문만 전송됩니다(바이너리 첨부 제외). 시뮬레이션 응답과 Anti-AI 모드는 어떠한 AI API 요청도 보내지 않습니다.',
            '선택적 원격 동기화(기본 비활성화): 설정 → 데이터 관리에서 사용자 지정 동기화 서버 URL을 입력하고 활성화한 경우에만 작동합니다. 활성화 시 지원되는 작업 공간 텍스트 기록과 메타데이터(공간, 캔버스 항목, 캔버스, 프리뷰, 버디 대화, 외부 AI 아카이브, AI 요약)가 전송되며, 비공개 개인 템플릿, 저장된 AI API 키 및 바이너리 미디어(이미지 및 파일 첨부)는 제외되어 로컬에만 유지됩니다.',
            '출처 URL 확인: 출처 및 참고 자료 추적기에서 출처 URL 확인을 직접 클릭하면 브라우저가 해당 외부 웹사이트로 요청을 보낼 수 있습니다.',
            'Google Fonts: 온라인 상태에서 외부 호스팅 폰트를 불러올 때 스타일시트 및 폰트 파일 요청이 Google Fonts로 전송될 수 있습니다.',
          ],
        },
        {
          heading: '4. 제3자 제공업체 및 호스팅 인프라',
          paragraphs: [
            '외부 AI 제공업체나 사용자 지정 동기화 서버를 연결할 경우, 전송된 데이터는 Messy Inspiration이 아닌 해당 제3자의 개인정보 처리방침과 보관 정책에 따라 처리됩니다.',
            '또한 실제 호스팅 제공업체에 따라 호스팅 인프라나 콘텐츠 전송 네트워크(CDN)가 표준 HTTP 접속 로그(IP 주소, 접속 시각, 브라우저 User-Agent 등)를 수집할 수 있습니다.',
          ],
        },
        {
          heading: '5. 데이터 관리, 내보내기 및 삭제',
          paragraphs: [
            '설정 → 데이터 관리에서 언제든 전체 또는 선택 백업(ZIP, JSON, TXT)을 내보낼 수 있으며, 개인 출처 링크와 바이너리를 제외한 클린 JSON 템플릿 파일도 내보낼 수 있습니다. ZIP과 JSON 내보내기에는 저장된 AI API 키가 제외됩니다(TXT는 자격 증명 없이 일반 텍스트만 내보냅니다). 독립적인 백업을 유지하는 것은 사용자의 책임입니다.',
            '개별 공간·캔버스·프리뷰·개인 템플릿 삭제나 샘플 데이터 초기화는 앱의 IndexedDB 저장소 내 기록을 제거하거나 교체하며, Local Storage의 브라우저 환경 설정이나 Service Worker Cache API의 오프라인 셸 파일은 브라우저의 사이트 데이터 삭제 기능을 사용할 때까지 유지됩니다.',
          ],
        },
        {
          heading: '6. 적용 범위 및 정보 제공 성격',
          paragraphs: [
            '사용자는 여러 국가와 지역에서 이 앱을 열 수 있습니다. 본 안내는 GDPR, UK GDPR, CCPA 또는 기타 법적 준수 인증을 주장하지 않으며 실용적인 정보 제공 초안으로 제공됩니다. 관리 정보는 아래 프로젝트 정보를 참고하세요.',
          ],
        },
      ],
    },
    terms: {
      id: 'terms',
      title: '이용 약관 (Terms of Use)',
      subtitle:
        '독립 창작 도구의 사용 목적, 콘텐츠 소유권 및 현실적인 책임 범위를 쉬운 말로 설명합니다.',
      sections: [
        {
          heading: '1. 성격 및 사용 목적',
          paragraphs: [
            'Messy Inspiration은 독립 창작자가 관리하는 가볍고 로컬 우선인 개인 작업 공간으로, 자유 메모, 시각 캔버스, 콘셉트 프리뷰, 버전 스냅샷, 출처 추적 및 수동 작업 저널을 위해 제공됩니다. AI 모드와 Anti-AI 모드를 자유롭게 사용할 수 있습니다.',
          ],
        },
        {
          heading: '2. 원본 콘텐츠 및 가져온 콘텐츠의 소유권',
          paragraphs: [
            '사용자가 Messy Inspiration에서 작성한 독창적 창작 자료의 소유권과 관련 법률에 따라 사용자에게 귀속되는 모든 지식재산권은 사용자에게 유지됩니다. Messy Inspiration은 사용자 콘텐츠에 대해 소유권, 게시 라이선스 또는 AI 학습 권리를 주장하지 않습니다.',
            '외부 이미지, 텍스트, 대화 기록 또는 참고 자료 등 가져온 제3자 콘텐츠에는 각 소유자의 권리와 약관이 계속 적용됩니다. 가져온 자료를 사용하거나 공유할 권한이 있는지 확인하는 책임은 사용자에게 있습니다.',
          ],
        },
        {
          heading: '3. 콘텐츠 및 출처에 대한 사용자 책임',
          paragraphs: [
            '저장하거나 가져오거나 제3자 AI 또는 동기화 서비스로 전송하는 자료에 대해 사용할 권한이 있는지 확인하는 책임은 사용자에게 있습니다.',
            '출처 및 참고 자료 추적기의 저작권, 이용 허가, 상업적 이용 및 저작자 표시 필드는 불확실성을 기록하기 위한 개인 정리 메모이며 법적 판정이 아닙니다.',
          ],
        },
        {
          heading: '4. 기술적 한계와 백업',
          paragraphs: [
            '본 앱은 "있는 그대로(as is)" 합리적인 노력 기준으로 제공됩니다. 브라우저 저장 한도, 오프라인 상태, 외부 URL의 CORS 제한 또는 제3자 AI/동기화 장애로 일부 기능이 제한되거나 중단될 수 있습니다. 중요한 작업물의 독립 백업을 유지하는 책임은 사용자에게 있습니다.',
          ],
        },
        {
          heading: '5. 합리적인 책임 제한',
          paragraphs: [
            '적용 법률이 허용하는 범위 내에서, 독립 창작자는 브라우저 데이터 삭제, 기기 고장, 백업 미비 또는 사용자가 연결하기로 선택한 제3자 AI 및 동기화 서비스로 인한 데이터 손실에 대해 책임을 지지 않습니다. 본 약관은 법적으로 포기할 수 없는 권리를 배제하지 않으며 법적 보호나 법규 준수를 보장한다고 주장하지 않습니다.',
          ],
        },
        {
          heading: '6. 업데이트 및 프로젝트 정보',
          paragraphs: [
            '이 정보성 초안 약관은 앱이 발전함에 따라 업데이트될 수 있습니다. 관리 정보는 아래 프로젝트 정보에 표시됩니다.',
          ],
        },
      ],
    },
    data_backup: {
      id: 'data_backup',
      title: '데이터 및 백업 안내 (Data & Backup Notice)',
      subtitle:
        '브라우저 로컬 저장소와 웹사이트 출처(Origin)의 동작 방식을 이해하고 창작물을 안전하게 보호하세요.',
      sections: [
        {
          heading: '1. 로컬 저장 방식',
          paragraphs: [
            '메모, 캔버스, 로컬에 저장된 이미지, 스냅샷, 출처 및 저널 기록은 브라우저의 IndexedDB(messy-inspiration-db)에 저장됩니다. 환경 설정은 Local Storage에, 오프라인 앱 셸은 Service Worker Cache API에 캐시되어 오프라인에서도 핵심 기능과 Anti-AI 기능을 계속 사용할 수 있습니다.',
          ],
        },
        {
          heading: '2. 브라우저 출처(Origin) 및 로컬 데이터 손실 시점',
          paragraphs: [
            '웹사이트의 브라우저 저장소는 프로토콜/스킴, 호스트/도메인, 포트로 구성된 정확한 "출처(Origin)"(예: https://example.com)와 연결됩니다. 서로 다른 도메인, 서브도메인, 프로토콜 또는 포트는 일반적으로 별도의 브라우저 저장소를 가지며, 같은 출처 아래의 서로 다른 경로는 일반적으로 동일한 브라우저 저장소를 공유합니다. 다른 브라우저와 다른 브라우저 프로필 역시 별도의 저장소를 가질 수 있습니다.',
          ],
          bullets: [
            '브라우저 사이트 데이터나 저장소를 삭제하면 IndexedDB 기록과 로컬에 저장된 이미지가 삭제될 수 있습니다. 브라우저를 제거하거나 사용자 프로필을 삭제하는 경우에도 브라우저 및 기기에 따라 로컬에 저장된 앱 데이터가 삭제될 수 있습니다.',
            '프라이빗/시크릿 브라우징 창에서 만든 데이터는 일반적으로 비공개 세션이 닫힐 때 폐기됩니다.',
            '기기 변경, 브라우저 변경, 브라우저 프로필 변경 또는 다른 출처(Origin)에서 앱을 열면 로컬 데이터가 자동으로 옮겨지지 않습니다.',
            '기기 고장이나 극심한 저장 공간 부족(브라우저의 저장 공간 자동 회수)으로 로컬 저장 데이터가 삭제될 수 있습니다.',
          ],
        },
        {
          heading: '3. 백업 및 복원 방법',
          paragraphs: [
            '단일 기기의 브라우저 저장소를 영구 보관함으로 간주하지 말고 정기적으로 백업을 내보내세요:',
          ],
          bullets: [
            '전체 또는 선택 ZIP 백업: 설정 → 데이터 관리 → 내보내기에서 ZIP을 선택하면 공간, 캔버스, 프리뷰, 비공개 개인 템플릿과 함께 로컬에 저장된 이미지, 첨부 파일, 버전 스냅샷, 출처, 저널 항목을 보존할 수 있습니다(보안을 위해 저장된 AI API 키는 내보내기 파일에서 제외됩니다).',
            '클린 템플릿 공유: 개인 메모나 연결 정보 없이 구조만 재사용하거나 공유하려면 개인 템플릿 패널에서 클린 JSON 템플릿을 내보내세요.',
            '브라우저, 기기 또는 출처 간 이동: 현재 브라우저에서 ZIP 백업을 내보낸 뒤 다른 브라우저, 기기 또는 출처에서 가져오기(병합 또는 대체)를 사용하세요.',
            '브라우저 영구 저장: 지원되는 환경에서는 데이터 관리에서 "영구 저장 권한 요청"을 누르면 자동 삭제 위험을 줄일 수 있으나 백업을 대신할 수는 없습니다.',
          ],
        },
      ],
    },
  },
};

export function getLegalNoticeBundle(language: AppLanguage = 'zh-TW'): LegalNoticeBundle {
  switch (language) {
    case 'zh-CN':
      return NOTICES_ZH_CN;
    case 'en':
      return NOTICES_EN;
    case 'ja':
      return NOTICES_JA;
    case 'ko':
      return NOTICES_KO;
    case 'zh-TW':
    default:
      return NOTICES_ZH_TW;
  }
}
