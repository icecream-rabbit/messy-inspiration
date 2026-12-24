import JSZip from 'jszip';
import {
  AiConnectionProfile,
  AiFeatureRouting,
  AiSummaryRecord,
  AppLanguage,
  AppearanceMode,
  ArchiveFolder,
  ArchiveProject,
  ArchiveRecord,
  ArchiveTag,
  BackupManifest,
  BackupManifestCategorySummary,
  CanvasItem,
  ChatFolder,
  ChatTag,
  ChatThread,
  CreativeCanvasDoc,
  CreativeJournalEntry,
  CreativePreviewData,
  CreativeVersionSnapshot,
  ExportCategory,
  ExportFormat,
  ExportScope,
  ImportConflictStrategy,
  LegalNoticeState,
  MessageAnnotation,
  MessySpaceDoc,
  MigrationBatchRecord,
  PersonalTemplateDoc,
  PreviewMediaDisplayMode,
  ReferenceAssetRecord,
  ResearchRecord,
  SerializedAiConnectionProfile,
  SerializedBlobPayload,
  SerializedCreativeCanvasDoc,
  SerializedSyncServiceConfig,
  SourceReferenceRecord,
  SyncConflictItem,
  SyncQueueEntry,
  SyncServiceConfig,
  VersionHistoryConfig,
  WorkspaceExportBundle,
  WorkspaceMode,
} from '../types/models';
import {
  applyRawStoreBatchAtomic,
  RawStoreWrite,
  RawWorkspaceDump,
  readAllRawWorkspaceStores,
  STORES,
} from './db';
import { getTranslations } from '../i18n/I18nContext';
import { getIntlLocale } from '../utils/formatters';
import {
  resolveReadableArchiveTranscript,
  unescapeLiteralNewlines,
} from '../utils/conversationFormatter';
import {
  exportReferencesToCsv,
  exportReferencesToMarkdown,
  exportResearchRecordsToCsv,
  exportResearchRecordsToMarkdown,
} from '../utils/referenceUtils';
import { resolveAndAssignArchiveProjects } from './archiveProjectResolver';
import { getRuntimeWorkspaceMode } from './workspaceMode';
import {
  inspectAndOpenZipArchive,
  readZipEntryBytesSafely,
  validateArchiveEntryPath,
  ZIP_SAFETY_LIMITS,
} from './bulkImportParsers';
import {
  mergeResearchBuddyAccessNonWidening,
  MIGRATION_BATCHES_META_KEY,
  sanitizeResearchRecordForRestore,
  sanitizeSourceReferenceForRestore,
  validateMigrationBatches,
} from './migrationMetadata';

export const BACKUP_SCHEMA_ID = 'messy-inspiration-backup' as const;
export const CURRENT_BACKUP_SCHEMA_VERSION = 7;
export const MIN_SUPPORTED_BACKUP_VERSION = 1;
export const BACKUP_APP_NAME = 'Messy Inspiration' as const;
export const BACKUP_APP_VERSION = '0.0.0';

/**
 * Canonical ordered list of all portable backup categories across BOTH
 * Anti-AI Mode and AI Mode. Never filtered by active workspace mode.
 */
export const ALL_EXPORT_CATEGORIES: readonly ExportCategory[] = [
  'canvas',
  'creative_canvas',
  'chat',
  'archive',
  'annotations',
  'preview',
  'ai_summaries',
  'personal_templates',
  'versions',
  'references',
  'research_library',
  'journal',
  'settings',
  'sync_queue',
] as const;

export const EXCLUDED_RUNTIME_ARTIFACTS: readonly string[] = [
  'active_abort_controllers',
  'pending_ui_requests',
  'in_memory_react_state',
  'transient_object_urls',
  'internal_seed_flags',
] as const;

const KNOWN_BUNDLE_KEYS = new Set([
  'schemaId',
  'exportVersion',
  'exportedAt',
  'appName',
  'appVersion',
  'manifest',
  'scope',
  'categories',
  'messySpaces',
  'canvasItems',
  'creativeCanvases',
  'chatThreads',
  'chatFolders',
  'chatTags',
  'archiveRecords',
  'archiveProjects',
  'archiveFolders',
  'archiveTags',
  'creativePreviews',
  'creativePreview',
  'personalTemplates',
  'aiSummaries',
  'creativeVersions',
  'sourceReferences',
  'researchRecords',
  'referenceAssets',
  'journalEntries',
  'messageAnnotations',
  'aiConnections',
  'aiFeatureRouting',
  'appearance',
  'appLanguage',
  'previewMediaMode',
  'versionHistoryConfig',
  'legalNoticeState',
  'syncServiceConfig',
  'syncConflicts',
  'syncQueue',
  'workspaceMode',
  'migrationBatches',
  'blobs',
]);

const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export interface BackupStorageAdapter {
  readAll: () => Promise<RawWorkspaceDump>;
  applyBatchAtomic: (writes: RawStoreWrite[]) => Promise<void>;
}

const defaultStorageAdapter: BackupStorageAdapter = {
  readAll: readAllRawWorkspaceStores,
  applyBatchAtomic: applyRawStoreBatchAtomic,
};

function sanitizeObject<T>(value: T): T {
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    return value.map((entry) => sanitizeObject(entry)) as unknown as T;
  }
  if (typeof Blob !== 'undefined' && value instanceof Blob) {
    return value;
  }
  const clean: Record<string, unknown> = {};
  for (const key of Object.keys(value as Record<string, unknown>)) {
    if (DANGEROUS_KEYS.has(key)) continue;
    clean[key] = sanitizeObject((value as Record<string, unknown>)[key]);
  }
  return clean as T;
}

function getMetaValue<T>(
  entries: Array<{ key: string; value: unknown }>,
  key: string
): T | undefined {
  const hit = entries.find((e) => e.key === key);
  return hit ? (hit.value as T) : undefined;
}

async function blobToBase64(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToBlob(base64: string, mimeType: string): Blob {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType || 'application/octet-stream' });
}

function sanitizeAiConnectionForExport(
  conn: AiConnectionProfile,
  includeSecrets: boolean
): { profile: SerializedAiConnectionProfile; redacted: boolean } {
  const { apiKeySecret, ...safe } = conn;
  const hasSecret = Boolean(apiKeySecret && apiKeySecret.trim().length > 0);
  if (includeSecrets) {
    return {
      profile: {
        ...safe,
        ...(hasSecret ? { apiKeySecret } : {}),
        hasApiKeyConfigured: Boolean(conn.hasApiKeyConfigured || hasSecret),
      },
      redacted: false,
    };
  }
  return {
    profile: {
      ...safe,
      hasApiKeyConfigured: false,
    },
    redacted: hasSecret,
  };
}

function sanitizeSyncConfigForExport(
  cfg: SyncServiceConfig | undefined,
  includeSecrets: boolean
): { config: SerializedSyncServiceConfig | undefined; redacted: boolean } {
  if (!cfg) return { config: undefined, redacted: false };
  const { authTokenSecret, ...safe } = cfg;
  const hasSecret = Boolean(authTokenSecret && authTokenSecret.trim().length > 0);
  if (includeSecrets) {
    return {
      config: {
        ...safe,
        ...(hasSecret ? { authTokenSecret } : {}),
        hasAuthTokenConfigured: Boolean(cfg.hasAuthTokenConfigured || hasSecret),
      },
      redacted: false,
    };
  }
  return {
    config: {
      ...safe,
      hasAuthTokenConfigured: false,
    },
    redacted: hasSecret,
  };
}

export interface ExportOptions {
  scope: ExportScope;
  categories: ExportCategory[];
  format: ExportFormat;
  selectedSpaceIds?: string[];
  selectedCanvasIds?: string[];
  selectedCreativeCanvasIds?: string[];
  selectedPreviewIds?: string[];
  selectedPersonalTemplateIds?: string[];
  selectedThreadIds?: string[];
  selectedArchiveIds?: string[];
  selectedVersionIds?: string[];
  selectedReferenceIds?: string[];
  selectedResearchIds?: string[];
  selectedJournalIds?: string[];
  /** Defaults to false: API keys and sync auth tokens are never exported accidentally. */
  includeSecrets?: boolean;
  language?: AppLanguage;
  /** Optional storage adapter override (used by automated tests). */
  adapter?: BackupStorageAdapter;
}

export async function exportWorkspaceData(options: ExportOptions): Promise<{
  blob: Blob;
  filename: string;
  manifest?: BackupManifest;
}> {
  const adapter = options.adapter ?? defaultStorageAdapter;
  const lang: AppLanguage = options.language ?? 'zh-TW';
  const includeSecrets = Boolean(options.includeSecrets);
  const dump = await adapter.readAll();

  // Extract portable appMeta entries (read-only, never mutates DB)
  const meta = dump.appMetaEntries ?? [];
  const chatFolders = getMetaValue<ChatFolder[]>(meta, 'chat_folders') ?? [];
  const chatTags = getMetaValue<ChatTag[]>(meta, 'chat_tags') ?? [];
  const archiveProjects = getMetaValue<ArchiveProject[]>(meta, 'archive_projects') ?? [];
  const archiveFolders = getMetaValue<ArchiveFolder[]>(meta, 'archive_folders') ?? [];
  const archiveTags = getMetaValue<ArchiveTag[]>(meta, 'archive_tags') ?? [];
  const aiFeatureRouting = getMetaValue<AiFeatureRouting[]>(meta, 'ai_feature_routing');
  const appearance = getMetaValue<AppearanceMode>(meta, 'appearance_mode');
  const appLanguage = getMetaValue<AppLanguage>(meta, 'app_language');
  const previewMediaMode = getMetaValue<PreviewMediaDisplayMode>(meta, 'preview_media_mode');
  const versionHistoryConfig = getMetaValue<VersionHistoryConfig>(meta, 'version_history_config');
  const legalNoticeState = getMetaValue<LegalNoticeState>(meta, 'legal_notice_state');
  const rawSyncServiceConfig = getMetaValue<SyncServiceConfig>(meta, 'sync_service_config');
  const syncConflicts = getMetaValue<SyncConflictItem[]>(meta, 'sync_conflicts');
  const storedWorkspaceMode = getMetaValue<WorkspaceMode>(meta, 'workspace_mode');
  const rawMigrationBatches = getMetaValue<unknown>(meta, MIGRATION_BATCHES_META_KEY);
  const migrationBatches = validateMigrationBatches(rawMigrationBatches);

  // Full Backup is strictly mode-independent and always includes ALL categories.
  const effectiveCategories: ExportCategory[] =
    options.scope === 'full'
      ? [...ALL_EXPORT_CATEGORIES]
      : Array.from(new Set(options.categories));

  const hasCat = (cat: ExportCategory) => effectiveCategories.includes(cat);
  const includeCanvas = hasCat('canvas');
  const includeCreativeCanvas = hasCat('creative_canvas');
  const includeChat = hasCat('chat');
  const includeArchive = hasCat('archive');
  const includeAnnotations = hasCat('annotations');
  const includePreview = hasCat('preview');
  const includeAiSummaries = hasCat('ai_summaries');
  const includePersonalTemplates = hasCat('personal_templates');
  const includeVersions = hasCat('versions');
  const includeReferences = hasCat('references');
  const includeResearchLibrary = hasCat('research_library');
  const includeJournal = hasCat('journal');
  const includeSettings = hasCat('settings');
  const includeSyncQueue = hasCat('sync_queue');

  const isSelective = options.scope === 'single' || options.scope === 'selected';

  const filteredCreativeCanvases = !includeCreativeCanvas
    ? []
    : isSelective
      ? dump.creativeCanvases.filter((cc) =>
          options.selectedCreativeCanvasIds?.includes(cc.id)
        )
      : dump.creativeCanvases;

  const filteredCanvas = !includeCanvas
    ? []
    : isSelective
      ? dump.canvasItems.filter((c) => options.selectedCanvasIds?.includes(c.id))
      : dump.canvasItems;

  const filteredSpaces = !includeCanvas
    ? []
    : isSelective
      ? options.selectedSpaceIds && options.selectedSpaceIds.length > 0
        ? dump.messySpaces.filter((sp) => options.selectedSpaceIds!.includes(sp.id))
        : dump.messySpaces.filter((sp) =>
            filteredCanvas.some((item) => item.spaceId === sp.id)
          )
      : dump.messySpaces;

  const filteredPreviews = !includePreview
    ? []
    : isSelective && options.selectedPreviewIds && options.selectedPreviewIds.length > 0
      ? dump.creativePreviews.filter((pv) =>
          options.selectedPreviewIds!.includes(pv.id)
        )
      : dump.creativePreviews;

  const filteredAiSummaries = !includeAiSummaries ? [] : dump.aiSummaries;

  const filteredPersonalTemplates = !includePersonalTemplates
    ? []
    : isSelective &&
        options.selectedPersonalTemplateIds &&
        options.selectedPersonalTemplateIds.length > 0
      ? dump.personalTemplates.filter((tp) =>
          options.selectedPersonalTemplateIds!.includes(tp.id)
        )
      : dump.personalTemplates;

  const filteredThreads = !includeChat
    ? []
    : isSelective
      ? dump.chatThreads.filter((t) => options.selectedThreadIds?.includes(t.id))
      : dump.chatThreads;

  const filteredArchive = !includeArchive
    ? []
    : isSelective
      ? dump.archiveRecords.filter((a) => options.selectedArchiveIds?.includes(a.id))
      : dump.archiveRecords;

  const filteredVersions = !includeVersions
    ? []
    : isSelective
      ? dump.creativeVersions.filter((v) => options.selectedVersionIds?.includes(v.id))
      : dump.creativeVersions;

  const filteredReferences = !includeReferences
    ? []
    : isSelective
      ? dump.sourceReferences.filter((r) => options.selectedReferenceIds?.includes(r.id))
      : dump.sourceReferences;

  const filteredResearch = !includeResearchLibrary
    ? []
    : isSelective
      ? (dump.researchRecords ?? []).filter((r) => options.selectedResearchIds?.includes(r.id))
      : (dump.researchRecords ?? []);

  // Include content-addressed referenceAssets referenced by exported Tracker or Research records (deduplicated)
  const neededAssetIds = new Set<string>();
  for (const r of filteredReferences) {
    if (r.assetId) neededAssetIds.add(r.assetId);
  }
  for (const r of filteredResearch) {
    if (r.assetId) neededAssetIds.add(r.assetId);
  }
  const allAssets = dump.referenceAssets ?? [];
  const filteredReferenceAssets =
    options.scope === 'full'
      ? allAssets
      : allAssets.filter((a) => neededAssetIds.has(a.id));

  const filteredJournal = !includeJournal
    ? []
    : isSelective
      ? dump.journalEntries.filter((j) => options.selectedJournalIds?.includes(j.id))
      : dump.journalEntries;

  // Include annotations when 'annotations' is explicitly selected OR attached to exported chats/archives
  const filteredThreadIdSet = new Set(filteredThreads.map((th) => th.id));
  const filteredArchiveIdSet = new Set(filteredArchive.map((ar) => ar.id));
  const filteredAnnotations =
    options.scope === 'full' || (includeAnnotations && !isSelective)
      ? dump.messageAnnotations
      : dump.messageAnnotations.filter(
          (ann) =>
            (ann.targetKind === 'chat_message' && filteredThreadIdSet.has(ann.containerId)) ||
            (ann.targetKind === 'archive_message' && filteredArchiveIdSet.has(ann.containerId))
        );

  const filteredSyncQueue = includeSyncQueue ? dump.syncQueue : [];

  // Secret handling (strictly stripped unless includeSecrets === true)
  let redactedSecretsCount = 0;
  const serializedAiConnections: SerializedAiConnectionProfile[] = includeSettings
    ? dump.aiConnections.map((conn) => {
        const res = sanitizeAiConnectionForExport(conn, includeSecrets);
        if (res.redacted) redactedSecretsCount += 1;
        return res.profile;
      })
    : [];

  const syncSanitized = includeSettings
    ? sanitizeSyncConfigForExport(rawSyncServiceConfig, includeSecrets)
    : { config: undefined, redacted: false };
  if (syncSanitized.redacted) redactedSecretsCount += 1;

  const exportedAt = new Date().toISOString();
  const dateStamp = exportedAt.slice(0, 10);

  const excludedCategories = ALL_EXPORT_CATEGORIES.filter(
    (cat) => !effectiveCategories.includes(cat)
  );

  const manifestCounts: Record<string, number> = {
    messySpaces: filteredSpaces.length,
    canvasItems: filteredCanvas.length,
    creativeCanvases: filteredCreativeCanvases.length,
    chatThreads: filteredThreads.length,
    chatFolders: includeChat ? chatFolders.length : 0,
    chatTags: includeChat ? chatTags.length : 0,
    archiveRecords: filteredArchive.length,
    archiveProjects: includeArchive ? archiveProjects.length : 0,
    archiveFolders: includeArchive ? archiveFolders.length : 0,
    archiveTags: includeArchive ? archiveTags.length : 0,
    messageAnnotations: filteredAnnotations.length,
    creativePreviews: filteredPreviews.length,
    aiSummaries: filteredAiSummaries.length,
    personalTemplates: filteredPersonalTemplates.length,
    creativeVersions: filteredVersions.length,
    sourceReferences: filteredReferences.length,
    researchRecords: filteredResearch.length,
    referenceAssets: filteredReferenceAssets.length,
    journalEntries: filteredJournal.length,
    aiConnections: serializedAiConnections.length,
    syncQueue: filteredSyncQueue.length,
    migrationBatches:
      options.scope === 'full' || includeReferences || includeResearchLibrary
        ? migrationBatches.length
        : 0,
  };

  const countByCat: Record<ExportCategory, number> = {
    canvas: filteredSpaces.length + filteredCanvas.length,
    creative_canvas: filteredCreativeCanvases.length,
    chat: filteredThreads.length,
    archive: filteredArchive.length,
    annotations: filteredAnnotations.length,
    preview: filteredPreviews.length,
    ai_summaries: filteredAiSummaries.length,
    personal_templates: filteredPersonalTemplates.length,
    versions: filteredVersions.length,
    references: filteredReferences.length,
    research_library: filteredResearch.length,
    journal: filteredJournal.length,
    settings:
      includeSettings
        ? serializedAiConnections.length +
          (aiFeatureRouting?.length ? 1 : 0) +
          (appearance ? 1 : 0) +
          (appLanguage ? 1 : 0) +
          (previewMediaMode ? 1 : 0) +
          (versionHistoryConfig ? 1 : 0) +
          (legalNoticeState ? 1 : 0) +
          (syncSanitized.config ? 1 : 0) +
          (syncConflicts?.length ?? 0)
        : 0,
    sync_queue: filteredSyncQueue.length,
  };

  const buildManifest = (blobCount: number): BackupManifest => {
    const categorySummaries: BackupManifestCategorySummary[] = ALL_EXPORT_CATEGORIES.map(
      (cat) => ({
        category: cat,
        recordCount: countByCat[cat],
        blobCount:
          cat === 'canvas' ||
          cat === 'creative_canvas' ||
          cat === 'references' ||
          cat === 'research_library'
            ? blobCount
            : undefined,
        included: effectiveCategories.includes(cat),
      })
    );
    return {
      schemaId: BACKUP_SCHEMA_ID,
      schemaVersion: CURRENT_BACKUP_SCHEMA_VERSION,
      exportVersion: CURRENT_BACKUP_SCHEMA_VERSION,
      appName: BACKUP_APP_NAME,
      appVersion: BACKUP_APP_VERSION,
      createdAt: exportedAt,
      sourceWorkspaceMode: storedWorkspaceMode ?? getRuntimeWorkspaceMode(),
      scope: options.scope,
      includedCategories: effectiveCategories,
      excludedCategories,
      counts: manifestCounts,
      attachmentCount: blobCount,
      categorySummaries,
      includesSecrets: includeSecrets,
      redactedSecretsCount,
      excludedRuntimeArtifacts: [
        ...EXCLUDED_RUNTIME_ARTIFACTS,
        ...(includeSecrets ? [] : ['api_keys_and_sync_tokens']),
      ],
    };
  };

  // TXT human-readable export
  if (options.format === 'txt') {
    const t = getTranslations(lang);
    const sections: string[] = [];
    const locale = getIntlLocale(lang);
    const exportHeaderByLang: Record<AppLanguage, string> = {
      en: `Messy Inspiration Export (${new Date().toLocaleString(locale)})`,
      'zh-TW': `Messy Inspiration 匯出紀錄 (${new Date().toLocaleString(locale)})`,
      'zh-CN': `Messy Inspiration 导出记录 (${new Date().toLocaleString(locale)})`,
      ja: `Messy Inspiration エクスポート (${new Date().toLocaleString(locale)})`,
      ko: `Messy Inspiration 내보내기 (${new Date().toLocaleString(locale)})`,
    };
    sections.push(exportHeaderByLang[lang] ?? exportHeaderByLang['zh-TW']);
    sections.push('====================================================');

    if (filteredSpaces.length > 0) {
      sections.push(`\n[${t.space.title}]`);
      filteredSpaces.forEach((sp) => sections.push(`- ${sp.title} (${sp.id})`));
    }

    if (filteredCanvas.length > 0) {
      sections.push(`\n[${t.settings.data.catCanvas}]`);
      filteredCanvas.forEach((c) => {
        const fallbackName = t.app.unnamedItem;
        sections.push(
          `\n- (${c.type}) ${c.title || c.fileName || fallbackName}\n  ${
            c.content || c.textPreview || c.url || ''
          }`
        );
      });
    }

    if (filteredThreads.length > 0) {
      sections.push(`\n\n[${t.nav.chatWithBuddies}]`);
      filteredThreads.forEach((th) => {
        const archivedTag = th.isArchived ? t.chat.archivedSuffix : '';
        sections.push(`\n${'='.repeat(48)}`);
        sections.push(`${th.title}${archivedTag}`);
        sections.push(
          `${t.chat.messageCount(th.messages.length)} · ${new Date(th.updatedAt).toLocaleString(locale)}`
        );
        sections.push(`${'-'.repeat(48)}`);
        th.messages.forEach((m, idx) => {
          const speaker = m.role === 'user' ? t.chat.senderUser : t.chat.headerTitle;
          const timeLabel = new Date(m.createdAt).toLocaleString(locale);
          const modelMeta = m.role === 'assistant' && m.modelLabel ? ` · ${m.modelLabel}` : '';
          sections.push(`\n### ${speaker} (#${idx + 1}) · ${timeLabel}${modelMeta}`);
          sections.push(unescapeLiteralNewlines(m.content).trim());
        });
      });
    }

    if (filteredArchive.length > 0) {
      sections.push(`\n\n[${t.archive.title}]`);
      filteredArchive.forEach((a) => {
        const sourceMessages = a.editedMessages ?? a.rawMessages;
        const resolved = resolveReadableArchiveTranscript(a, sourceMessages, {
          userLabel: t.archive.detail.speakerUser,
          assistantLabel: a.providerMeta?.providerName || t.archive.detail.speakerAi,
          systemLabel: t.archive.detail.speakerSystem,
        });
        const displayTitle = a.editedTitle || a.title;
        sections.push(`\n${'='.repeat(48)}`);
        sections.push(`${displayTitle}`);
        sections.push(
          `${t.archive.detail.platformMeta(a.sourcePlatform ?? 'other')} · ${t.archive.detail.formatMeta(
            resolved.detectedFormat.toUpperCase()
          )} · ${new Date(a.importedAt ?? a.createdAt).toLocaleString(locale)}`
        );
        if (a.userNotes?.trim()) {
          sections.push(`\n${t.archive.detail.personalNotesHeading}:\n${a.userNotes.trim()}`);
        }
        sections.push(`${'-'.repeat(48)}`);
        resolved.turns.forEach((turn) => {
          const roleLabel =
            turn.role === 'user'
              ? 'User'
              : turn.role === 'system'
                ? 'System'
                : 'Assistant';
          const metaParts = [
            turn.speakerName || roleLabel,
            `#${turn.turnNumber}`,
            new Date(turn.timestamp).toLocaleString(locale),
            turn.modelName,
          ].filter(Boolean);
          sections.push(`\n${metaParts.join(' · ')}`);
          sections.push(turn.content.trim());
          sections.push('');
        });
      });
    }

    if (filteredAnnotations.length > 0) {
      sections.push(`\n\n[${t.settings.data.catAnnotations}]`);
      filteredAnnotations.forEach((ann) => {
        sections.push(`- [${ann.category} / ${ann.visibilityMode}] ${ann.content}`);
      });
    }

    if (filteredCreativeCanvases.length > 0) {
      sections.push(`\n\n[${t.creativeCanvas.title}]`);
      filteredCreativeCanvases.forEach((cc) => {
        sections.push(`\n## ${cc.title} (${cc.elements.length} items, ${cc.strokes.length} strokes)`);
        cc.elements.forEach((el) => {
          const textBody = el.text || el.title || el.fileName || '';
          if (textBody) sections.push(`- (${el.kind}) ${textBody}`);
        });
      });
    }

    if (includePreview && filteredPreviews.length > 0) {
      sections.push(`\n\n[${t.preview.title}]`);
      filteredPreviews.forEach((pv) => {
        const kindLabel = pv.canonKind ? ` [${t.preview.canonKinds[pv.canonKind]}]` : '';
        sections.push(`\n## ${pv.conceptTitle}${kindLabel}`);
        if (pv.conceptSummary) {
          sections.push(`${t.preview.conceptSummaryAria}: ${pv.conceptSummary}`);
        }
        pv.fragments.forEach((fr) => sections.push(`- ${fr.name}: ${fr.summary}`));
      });
    }

    if (filteredAiSummaries.length > 0) {
      sections.push(`\n\n[${t.settings.data.catAiSummaries}]`);
      filteredAiSummaries.forEach((sum) => {
        sections.push(`- ${sum.title} (v${sum.versionNumber})`);
      });
    }

    if (filteredPersonalTemplates.length > 0) {
      sections.push(`\n\n[${t.settings.data.catPersonalTemplates}]`);
      filteredPersonalTemplates.forEach((tp) => {
        sections.push(`- [${tp.scope}] ${tp.title}${tp.description ? `: ${tp.description}` : ''}`);
      });
    }

    if (filteredVersions.length > 0) {
      sections.push(`\n\n[${t.versions.title}]`);
      filteredVersions.forEach((v) => {
        sections.push(
          `\n## ${v.title} (${v.snapshotType} · ${new Date(v.createdAt).toLocaleString(locale)})`
        );
        if (v.changeDescription) sections.push(v.changeDescription);
        sections.push(v.plainTextSnapshot);
      });
    }

    if (filteredReferences.length > 0) {
      sections.push(`\n\n[${t.references.title}]`);
      filteredReferences.forEach((r) => {
        sections.push(`\n## ${r.title || r.sourceUrl || r.id}`);
        if (r.sourceUrl) sections.push(`URL: ${r.sourceUrl}`);
        if (r.creator) sections.push(`${t.references.fieldCreator}: ${r.creator}`);
        if (r.publisherOrPlatform) sections.push(`${t.references.fieldPublisher}: ${r.publisherOrPlatform}`);
        sections.push(
          `Rights: copyright=${r.copyrightStatus}, permission=${r.usagePermission}, commercial=${r.commercialUse}, attribution=${r.attribution}`
        );
        if (r.notes) sections.push(r.notes);
      });
    }

    if (filteredResearch.length > 0) {
      sections.push(`\n\n[Research Library]`);
      filteredResearch.forEach((r) => {
        sections.push(`\n## ${r.title || r.sourceUrl || r.id}`);
        if (r.sourceUrl) sections.push(`URL: ${r.sourceUrl}`);
        sections.push(`Verification: ${r.verificationStatus} | Evidence: ${r.evidenceStrength}`);
        if (r.userNotes) sections.push(`User Notes: ${r.userNotes}`);
        if (r.originalContent) sections.push(`Original Content: ${r.originalContent}`);
        if (r.aiEvaluation) {
          sections.push(`AI Evaluation (${r.aiEvaluation.modelLabel}): ${r.aiEvaluation.summary}`);
        }
      });
    }

    if (filteredJournal.length > 0) {
      sections.push(`\n\n[${t.journal.title}]`);
      filteredJournal.forEach((j) => {
        sections.push(
          `\n## ${j.title || j.id} (${new Date(j.entryTimestamp).toLocaleString(locale)})`
        );
        if (j.category) sections.push(`${t.journal.fieldCategory}: ${j.category}`);
        if (j.tags.length > 0) sections.push(`${t.journal.fieldTags}: ${j.tags.join(', ')}`);
        sections.push(j.body);
      });
    }

    return {
      blob: new Blob([sections.join('\n')], { type: 'text/plain;charset=utf-8' }),
      filename: `messy-inspiration-${dateStamp}.txt`,
      manifest: buildManifest(0),
    };
  }

  // CSV portable export (references or research library metadata)
  if (options.format === 'csv') {
    const useResearch = includeResearchLibrary && !includeReferences;
    const csvText = useResearch
      ? exportResearchRecordsToCsv(filteredResearch)
      : exportReferencesToCsv(filteredReferences);
    const label = useResearch ? 'research-library' : 'source-references';
    return {
      blob: new Blob(['\ufeff' + csvText], { type: 'text/csv;charset=utf-8' }),
      filename: `messy-inspiration-${label}-${dateStamp}.csv`,
      manifest: buildManifest(0),
    };
  }

  // Markdown portable export (references and/or research library)
  if (options.format === 'md') {
    const mdParts: string[] = [];
    if (includeReferences && filteredReferences.length > 0) {
      mdParts.push(exportReferencesToMarkdown(filteredReferences));
    }
    if (includeResearchLibrary && filteredResearch.length > 0) {
      mdParts.push(exportResearchRecordsToMarkdown(filteredResearch));
    }
    if (mdParts.length === 0) {
      mdParts.push(
        includeResearchLibrary
          ? exportResearchRecordsToMarkdown([])
          : exportReferencesToMarkdown([])
      );
    }
    return {
      blob: new Blob([mdParts.join('\n\n---\n\n')], {
        type: 'text/markdown;charset=utf-8',
      }),
      filename: `messy-inspiration-export-${dateStamp}.md`,
      manifest: buildManifest(0),
    };
  }

  // ZIP Complete Backup
  if (options.format === 'zip') {
    const zip = new JSZip();
    const assetsFolder = zip.folder('assets');
    let blobCount = 0;

    const serializedCanvas = filteredCanvas.map(({ blob, ...rest }) => {
      let blobAssetKey: string | undefined;
      if (blob && assetsFolder) {
        const safeName = (rest.fileName || `${rest.id}.bin`).replace(/[^\w.-]/g, '_');
        blobAssetKey = `assets/${rest.id}_${safeName}`;
        assetsFolder.file(`${rest.id}_${safeName}`, blob);
        blobCount += 1;
      }
      return {
        ...rest,
        hasBinaryBlob: Boolean(blob),
        blobAssetKey,
      };
    });

    const serializedThreads = filteredThreads.map((thread) => ({
      ...thread,
      messages: thread.messages.map(({ attachments, ...msgRest }) => ({
        ...msgRest,
        attachments: attachments?.map(({ blob, ...attRest }) => {
          let blobAssetKey: string | undefined;
          if (blob && assetsFolder) {
            const safeName = attRest.name.replace(/[^\w.-]/g, '_');
            blobAssetKey = `assets/${attRest.id}_${safeName}`;
            assetsFolder.file(`${attRest.id}_${safeName}`, blob);
            blobCount += 1;
          }
          return {
            ...attRest,
            hasBinaryBlob: Boolean(blob),
            blobAssetKey,
          };
        }),
      })),
    }));

    const serializedCreativeCanvases: SerializedCreativeCanvasDoc[] =
      filteredCreativeCanvases.map((cc) => ({
        ...cc,
        elements: cc.elements.map(({ blob, ...elRest }) => {
          let blobAssetKey: string | undefined;
          if (blob && assetsFolder) {
            const safeName = (elRest.fileName || `${elRest.id}.bin`).replace(
              /[^\w.-]/g,
              '_'
            );
            blobAssetKey = `assets/cc_${cc.id}_${elRest.id}_${safeName}`;
            assetsFolder.file(`cc_${cc.id}_${elRest.id}_${safeName}`, blob);
            blobCount += 1;
          }
          return {
            ...elRest,
            hasBinaryBlob: Boolean(blob),
            blobAssetKey,
          };
        }),
      }));

    const serializedReferences = filteredReferences.map(({ imageBlob, ...rest }) => {
      let blobAssetKey: string | undefined;
      if (imageBlob && assetsFolder) {
        const safeName = (rest.imageFileName || `${rest.id}.bin`).replace(
          /[^\w.-]/g,
          '_'
        );
        blobAssetKey = `assets/ref_${rest.id}_${safeName}`;
        assetsFolder.file(`ref_${rest.id}_${safeName}`, imageBlob);
        blobCount += 1;
      }
      return {
        ...rest,
        hasBinaryBlob: Boolean(imageBlob),
        blobAssetKey,
      };
    });

    const serializedResearch = filteredResearch.map(({ attachmentBlob, ...rest }) => {
      let blobAssetKey: string | undefined;
      if (attachmentBlob && assetsFolder) {
        const safeName = (rest.attachmentFileName || `${rest.id}.bin`).replace(
          /[^\w.-]/g,
          '_'
        );
        blobAssetKey = `assets/res_${rest.id}_${safeName}`;
        assetsFolder.file(`res_${rest.id}_${safeName}`, attachmentBlob);
        blobCount += 1;
      }
      return {
        ...rest,
        hasBinaryBlob: Boolean(attachmentBlob),
        blobAssetKey,
      };
    });

    const serializedReferenceAssets = filteredReferenceAssets.map(
      ({ blob, thumbnailBlob, ...rest }) => {
        let blobAssetKey: string | undefined;
        let thumbnailAssetKey: string | undefined;
        if (blob && assetsFolder) {
          const safeName = (rest.fileName || `${rest.id}.bin`).replace(
            /[^\w.-]/g,
            '_'
          );
          blobAssetKey = `assets/shared_${rest.id}_${safeName}`;
          assetsFolder.file(`shared_${rest.id}_${safeName}`, blob);
          blobCount += 1;
        }
        if (thumbnailBlob && assetsFolder) {
          thumbnailAssetKey = `assets/thumb_${rest.id}.webp`;
          assetsFolder.file(`thumb_${rest.id}.webp`, thumbnailBlob);
        }
        return {
          ...rest,
          hasBinaryBlob: Boolean(blob),
          blobAssetKey,
          hasThumbnailBlob: Boolean(thumbnailBlob),
          thumbnailAssetKey,
        };
      }
    );

    const manifest = buildManifest(blobCount);
    const bundle: WorkspaceExportBundle = {
      schemaId: BACKUP_SCHEMA_ID,
      exportVersion: CURRENT_BACKUP_SCHEMA_VERSION,
      exportedAt,
      appName: BACKUP_APP_NAME,
      appVersion: BACKUP_APP_VERSION,
      manifest,
      scope: options.scope,
      categories: effectiveCategories,
      messySpaces: includeCanvas ? filteredSpaces : undefined,
      canvasItems: serializedCanvas,
      creativeCanvases: includeCreativeCanvas ? serializedCreativeCanvases : undefined,
      chatThreads: serializedThreads,
      chatFolders: includeChat ? chatFolders : undefined,
      chatTags: includeChat ? chatTags : undefined,
      archiveRecords: filteredArchive,
      archiveProjects: includeArchive ? archiveProjects : undefined,
      archiveFolders: includeArchive ? archiveFolders : undefined,
      archiveTags: includeArchive ? archiveTags : undefined,
      creativePreviews: includePreview ? filteredPreviews : undefined,
      creativePreview: includePreview ? filteredPreviews[0] : undefined,
      personalTemplates: includePersonalTemplates ? filteredPersonalTemplates : undefined,
      aiSummaries: includeAiSummaries ? filteredAiSummaries : undefined,
      creativeVersions: includeVersions ? filteredVersions : undefined,
      sourceReferences: includeReferences ? serializedReferences : undefined,
      researchRecords: includeResearchLibrary ? serializedResearch : undefined,
      referenceAssets:
        filteredReferenceAssets.length > 0 || includeReferences || includeResearchLibrary
          ? serializedReferenceAssets
          : undefined,
      journalEntries: includeJournal ? filteredJournal : undefined,
      messageAnnotations: filteredAnnotations.length > 0 || includeAnnotations
        ? filteredAnnotations
        : undefined,
      aiConnections: includeSettings ? serializedAiConnections : undefined,
      aiFeatureRouting: includeSettings ? aiFeatureRouting : undefined,
      appearance: includeSettings ? appearance : undefined,
      appLanguage: includeSettings ? appLanguage : undefined,
      previewMediaMode: includeSettings ? previewMediaMode : undefined,
      versionHistoryConfig: includeSettings ? versionHistoryConfig : undefined,
      legalNoticeState: includeSettings ? legalNoticeState : undefined,
      syncServiceConfig: includeSettings ? syncSanitized.config : undefined,
      syncConflicts: includeSettings ? syncConflicts : undefined,
      syncQueue: includeSyncQueue ? filteredSyncQueue : undefined,
      workspaceMode: includeSettings ? storedWorkspaceMode : undefined,
      migrationBatches:
        (options.scope === 'full' || includeReferences || includeResearchLibrary) &&
        migrationBatches.length > 0
          ? migrationBatches
          : undefined,
    };

    zip.file('backup.json', JSON.stringify(bundle, null, 2));
    const zipBlob = await zip.generateAsync({ type: 'blob' });
    return {
      blob: zipBlob,
      filename: `messy-inspiration-backup-${dateStamp}.zip`,
      manifest,
    };
  }

  // JSON Portable Backup (single-file with embedded base64 blobs)
  const blobsMap: Record<string, SerializedBlobPayload> = {};
  let blobCount = 0;

  const serializedCanvas = await Promise.all(
    filteredCanvas.map(async ({ blob, ...rest }) => {
      let blobAssetKey: string | undefined;
      if (blob) {
        blobAssetKey = `canvas_${rest.id}`;
        blobsMap[blobAssetKey] = {
          id: blobAssetKey,
          mimeType: blob.type || rest.mimeType || 'application/octet-stream',
          base64: await blobToBase64(blob),
        };
        blobCount += 1;
      }
      return {
        ...rest,
        hasBinaryBlob: Boolean(blob),
        blobAssetKey,
      };
    })
  );

  const serializedThreads = await Promise.all(
    filteredThreads.map(async (thread) => ({
      ...thread,
      messages: await Promise.all(
        thread.messages.map(async ({ attachments, ...msgRest }) => ({
          ...msgRest,
          attachments: attachments
            ? await Promise.all(
                attachments.map(async ({ blob, ...attRest }) => {
                  let blobAssetKey: string | undefined;
                  if (blob) {
                    blobAssetKey = `att_${attRest.id}`;
                    blobsMap[blobAssetKey] = {
                      id: blobAssetKey,
                      mimeType:
                        blob.type || attRest.mimeType || 'application/octet-stream',
                      base64: await blobToBase64(blob),
                    };
                    blobCount += 1;
                  }
                  return {
                    ...attRest,
                    hasBinaryBlob: Boolean(blob),
                    blobAssetKey,
                  };
                })
              )
            : undefined,
        }))
      ),
    }))
  );

  const serializedCreativeCanvases: SerializedCreativeCanvasDoc[] =
    await Promise.all(
      filteredCreativeCanvases.map(async (cc) => ({
        ...cc,
        elements: await Promise.all(
          cc.elements.map(async ({ blob, ...elRest }) => {
            let blobAssetKey: string | undefined;
            if (blob) {
              blobAssetKey = `cc_${cc.id}_${elRest.id}`;
              blobsMap[blobAssetKey] = {
                id: blobAssetKey,
                mimeType: blob.type || elRest.mimeType || 'application/octet-stream',
                base64: await blobToBase64(blob),
              };
              blobCount += 1;
            }
            return {
              ...elRest,
              hasBinaryBlob: Boolean(blob),
              blobAssetKey,
            };
          })
        ),
      }))
    );

  const serializedReferences = await Promise.all(
    filteredReferences.map(async ({ imageBlob, ...rest }) => {
      let blobAssetKey: string | undefined;
      if (imageBlob) {
        blobAssetKey = `ref_${rest.id}`;
        blobsMap[blobAssetKey] = {
          id: blobAssetKey,
          mimeType: imageBlob.type || rest.imageMimeType || 'application/octet-stream',
          base64: await blobToBase64(imageBlob),
        };
        blobCount += 1;
      }
      return {
        ...rest,
        hasBinaryBlob: Boolean(imageBlob),
        blobAssetKey,
      };
    })
  );

  const serializedResearch = await Promise.all(
    filteredResearch.map(async ({ attachmentBlob, ...rest }) => {
      let blobAssetKey: string | undefined;
      if (attachmentBlob) {
        blobAssetKey = `res_${rest.id}`;
        blobsMap[blobAssetKey] = {
          id: blobAssetKey,
          mimeType:
            attachmentBlob.type || rest.attachmentMimeType || 'application/octet-stream',
          base64: await blobToBase64(attachmentBlob),
        };
        blobCount += 1;
      }
      return {
        ...rest,
        hasBinaryBlob: Boolean(attachmentBlob),
        blobAssetKey,
      };
    })
  );

  const serializedReferenceAssets = await Promise.all(
    filteredReferenceAssets.map(async ({ blob, thumbnailBlob, ...rest }) => {
      let blobAssetKey: string | undefined;
      let thumbnailAssetKey: string | undefined;
      if (blob) {
        blobAssetKey = `shared_${rest.id}`;
        blobsMap[blobAssetKey] = {
          id: blobAssetKey,
          mimeType: blob.type || rest.mimeType || 'application/octet-stream',
          base64: await blobToBase64(blob),
        };
        blobCount += 1;
      }
      if (thumbnailBlob) {
        thumbnailAssetKey = `thumb_${rest.id}`;
        blobsMap[thumbnailAssetKey] = {
          id: thumbnailAssetKey,
          mimeType: thumbnailBlob.type || 'image/webp',
          base64: await blobToBase64(thumbnailBlob),
        };
      }
      return {
        ...rest,
        hasBinaryBlob: Boolean(blob),
        blobAssetKey,
        hasThumbnailBlob: Boolean(thumbnailBlob),
        thumbnailAssetKey,
      };
    })
  );

  const manifest = buildManifest(blobCount);
  const bundle: WorkspaceExportBundle = {
    schemaId: BACKUP_SCHEMA_ID,
    exportVersion: CURRENT_BACKUP_SCHEMA_VERSION,
    exportedAt,
    appName: BACKUP_APP_NAME,
    appVersion: BACKUP_APP_VERSION,
    manifest,
    scope: options.scope,
    categories: effectiveCategories,
    messySpaces: includeCanvas ? filteredSpaces : undefined,
    canvasItems: serializedCanvas,
    creativeCanvases: includeCreativeCanvas ? serializedCreativeCanvases : undefined,
    chatThreads: serializedThreads,
    chatFolders: includeChat ? chatFolders : undefined,
    chatTags: includeChat ? chatTags : undefined,
    archiveRecords: filteredArchive,
    archiveProjects: includeArchive ? archiveProjects : undefined,
    archiveFolders: includeArchive ? archiveFolders : undefined,
    archiveTags: includeArchive ? archiveTags : undefined,
    creativePreviews: includePreview ? filteredPreviews : undefined,
    creativePreview: includePreview ? filteredPreviews[0] : undefined,
    personalTemplates: includePersonalTemplates ? filteredPersonalTemplates : undefined,
    aiSummaries: includeAiSummaries ? filteredAiSummaries : undefined,
    creativeVersions: includeVersions ? filteredVersions : undefined,
    sourceReferences: includeReferences ? serializedReferences : undefined,
    researchRecords: includeResearchLibrary ? serializedResearch : undefined,
    referenceAssets:
      filteredReferenceAssets.length > 0 || includeReferences || includeResearchLibrary
        ? serializedReferenceAssets
        : undefined,
    journalEntries: includeJournal ? filteredJournal : undefined,
    messageAnnotations: filteredAnnotations.length > 0 || includeAnnotations
      ? filteredAnnotations
      : undefined,
    aiConnections: includeSettings ? serializedAiConnections : undefined,
    aiFeatureRouting: includeSettings ? aiFeatureRouting : undefined,
    appearance: includeSettings ? appearance : undefined,
    appLanguage: includeSettings ? appLanguage : undefined,
    previewMediaMode: includeSettings ? previewMediaMode : undefined,
    versionHistoryConfig: includeSettings ? versionHistoryConfig : undefined,
    legalNoticeState: includeSettings ? legalNoticeState : undefined,
    syncServiceConfig: includeSettings ? syncSanitized.config : undefined,
    syncConflicts: includeSettings ? syncConflicts : undefined,
    syncQueue: includeSyncQueue ? filteredSyncQueue : undefined,
    workspaceMode: includeSettings ? storedWorkspaceMode : undefined,
    migrationBatches:
      (options.scope === 'full' || includeReferences || includeResearchLibrary) &&
      migrationBatches.length > 0
        ? migrationBatches
        : undefined,
    blobs: blobsMap,
  };

  return {
    blob: new Blob([JSON.stringify(bundle, null, 2)], {
      type: 'application/json;charset=utf-8',
    }),
    filename: `messy-inspiration-${dateStamp}.json`,
    manifest,
  };
}

// ---------------------------------------------------------------------------
// Parsing, Validation & Manifest Normalization (v1..v6 Backward-Compatible)
// ---------------------------------------------------------------------------

export interface ParsedBackupPackage {
  format: 'json' | 'txt' | 'zip';
  schemaVersion: number;
  exportedAt?: string;
  appVersion?: string;
  sourceWorkspaceMode?: WorkspaceMode;
  includesSecrets: boolean;
  manifest?: BackupManifest;
  unsupportedCategories: string[];
  parseWarnings: string[];
  messySpaces?: MessySpaceDoc[];
  canvasItems: CanvasItem[];
  creativeCanvases?: CreativeCanvasDoc[];
  chatThreads: ChatThread[];
  chatFolders?: ChatFolder[];
  chatTags?: ChatTag[];
  archiveRecords: ArchiveRecord[];
  archiveProjects?: ArchiveProject[];
  archiveFolders?: ArchiveFolder[];
  archiveTags?: ArchiveTag[];
  creativePreviews?: CreativePreviewData[];
  creativePreview?: CreativePreviewData;
  personalTemplates?: PersonalTemplateDoc[];
  aiSummaries?: AiSummaryRecord[];
  creativeVersions?: CreativeVersionSnapshot[];
  sourceReferences?: SourceReferenceRecord[];
  researchRecords?: ResearchRecord[];
  referenceAssets?: ReferenceAssetRecord[];
  journalEntries?: CreativeJournalEntry[];
  messageAnnotations?: MessageAnnotation[];
  aiConnections?: AiConnectionProfile[];
  aiFeatureRouting?: AiFeatureRouting[];
  appearance?: AppearanceMode;
  appLanguage?: AppLanguage;
  previewMediaMode?: PreviewMediaDisplayMode;
  versionHistoryConfig?: VersionHistoryConfig;
  legalNoticeState?: LegalNoticeState;
  syncServiceConfig?: SyncServiceConfig;
  syncConflicts?: SyncConflictItem[];
  syncQueue?: SyncQueueEntry[];
  workspaceMode?: WorkspaceMode;
  migrationBatches?: MigrationBatchRecord[];
}

function validateAndNormalizeBundleObject(
  rawParsed: unknown,
  language: AppLanguage
): {
  bundle: WorkspaceExportBundle;
  schemaVersion: number;
  unsupportedCategories: string[];
} {
  const svc = getTranslations(language).services;

  if (!rawParsed || typeof rawParsed !== 'object' || Array.isArray(rawParsed)) {
    throw new Error(svc.invalidBackupIdentifier);
  }

  const sanitized = sanitizeObject(rawParsed) as Record<string, unknown>;
  if (sanitized.appName !== BACKUP_APP_NAME) {
    throw new Error(svc.invalidBackupIdentifier);
  }

  const rawVersion = sanitized.exportVersion;
  const schemaVersion =
    rawVersion === undefined || rawVersion === null
      ? 1
      : typeof rawVersion === 'number' && Number.isFinite(rawVersion)
        ? Math.floor(rawVersion)
        : NaN;

  if (
    Number.isNaN(schemaVersion) ||
    schemaVersion < MIN_SUPPORTED_BACKUP_VERSION ||
    schemaVersion > CURRENT_BACKUP_SCHEMA_VERSION
  ) {
    throw new Error(svc.unsupportedBackupVersion(String(rawVersion)));
  }

  const arrayFields = [
    'messySpaces',
    'canvasItems',
    'creativeCanvases',
    'chatThreads',
    'chatFolders',
    'chatTags',
    'archiveRecords',
    'archiveProjects',
    'archiveFolders',
    'archiveTags',
    'creativePreviews',
    'personalTemplates',
    'aiSummaries',
    'creativeVersions',
    'sourceReferences',
    'researchRecords',
    'referenceAssets',
    'journalEntries',
    'messageAnnotations',
    'aiConnections',
    'aiFeatureRouting',
    'syncConflicts',
    'syncQueue',
    'migrationBatches',
  ];
  for (const field of arrayFields) {
    if (sanitized[field] !== undefined && !Array.isArray(sanitized[field])) {
      throw new Error(svc.invalidBackupIdentifier);
    }
  }

  const unsupportedCategories: string[] = [];
  for (const key of Object.keys(sanitized)) {
    if (!KNOWN_BUNDLE_KEYS.has(key)) {
      unsupportedCategories.push(key);
    }
  }
  if (Array.isArray(sanitized.categories)) {
    for (const c of sanitized.categories) {
      if (
        typeof c === 'string' &&
        !(ALL_EXPORT_CATEGORIES as readonly string[]).includes(c)
      ) {
        if (!unsupportedCategories.includes(c)) unsupportedCategories.push(c);
      }
    }
  }

  return {
    bundle: sanitized as unknown as WorkspaceExportBundle,
    schemaVersion,
    unsupportedCategories,
  };
}

function synthesizeManifestIfMissing(
  pkg: Omit<ParsedBackupPackage, 'manifest'>,
  embedded?: BackupManifest
): BackupManifest {
  if (embedded && typeof embedded === 'object' && embedded.schemaId === BACKUP_SCHEMA_ID) {
    return embedded;
  }
  const counts: Record<string, number> = {
    messySpaces: pkg.messySpaces?.length ?? 0,
    canvasItems: pkg.canvasItems.length,
    creativeCanvases: pkg.creativeCanvases?.length ?? 0,
    chatThreads: pkg.chatThreads.length,
    chatFolders: pkg.chatFolders?.length ?? 0,
    chatTags: pkg.chatTags?.length ?? 0,
    archiveRecords: pkg.archiveRecords.length,
    archiveProjects: pkg.archiveProjects?.length ?? 0,
    archiveFolders: pkg.archiveFolders?.length ?? 0,
    archiveTags: pkg.archiveTags?.length ?? 0,
    messageAnnotations: pkg.messageAnnotations?.length ?? 0,
    creativePreviews:
      pkg.creativePreviews?.length ?? (pkg.creativePreview ? 1 : 0),
    aiSummaries: pkg.aiSummaries?.length ?? 0,
    personalTemplates: pkg.personalTemplates?.length ?? 0,
    creativeVersions: pkg.creativeVersions?.length ?? 0,
    sourceReferences: pkg.sourceReferences?.length ?? 0,
    researchRecords: pkg.researchRecords?.length ?? 0,
    referenceAssets: pkg.referenceAssets?.length ?? 0,
    journalEntries: pkg.journalEntries?.length ?? 0,
    aiConnections: pkg.aiConnections?.length ?? 0,
    syncQueue: pkg.syncQueue?.length ?? 0,
    migrationBatches: pkg.migrationBatches?.length ?? 0,
  };

  const hasCatData: Record<ExportCategory, boolean> = {
    canvas: counts.messySpaces > 0 || counts.canvasItems > 0,
    creative_canvas: counts.creativeCanvases > 0,
    chat: counts.chatThreads > 0 || counts.chatFolders > 0 || counts.chatTags > 0,
    archive:
      counts.archiveRecords > 0 ||
      counts.archiveProjects > 0 ||
      counts.archiveFolders > 0 ||
      counts.archiveTags > 0,
    annotations: counts.messageAnnotations > 0,
    preview: counts.creativePreviews > 0,
    ai_summaries: counts.aiSummaries > 0,
    personal_templates: counts.personalTemplates > 0,
    versions: counts.creativeVersions > 0,
    references: counts.sourceReferences > 0,
    research_library: counts.researchRecords > 0,
    journal: counts.journalEntries > 0,
    settings: Boolean(
      counts.aiConnections > 0 ||
        pkg.aiFeatureRouting?.length ||
        pkg.appearance ||
        pkg.appLanguage ||
        pkg.previewMediaMode ||
        pkg.versionHistoryConfig ||
        pkg.legalNoticeState ||
        pkg.syncServiceConfig ||
        pkg.syncConflicts?.length
    ),
    sync_queue: counts.syncQueue > 0,
  };

  const includedCategories = ALL_EXPORT_CATEGORIES.filter((c) => hasCatData[c]);
  const excludedCategories = ALL_EXPORT_CATEGORIES.filter((c) => !hasCatData[c]);

  return {
    schemaId: BACKUP_SCHEMA_ID,
    schemaVersion: pkg.schemaVersion,
    exportVersion: pkg.schemaVersion,
    appName: BACKUP_APP_NAME,
    appVersion: pkg.appVersion ?? 'legacy',
    createdAt: pkg.exportedAt ?? '',
    sourceWorkspaceMode: pkg.sourceWorkspaceMode,
    scope: 'full',
    includedCategories,
    excludedCategories,
    counts,
    attachmentCount: counts.referenceAssets,
    categorySummaries: ALL_EXPORT_CATEGORIES.map((cat) => ({
      category: cat,
      recordCount:
        cat === 'canvas'
          ? counts.messySpaces + counts.canvasItems
          : cat === 'creative_canvas'
            ? counts.creativeCanvases
            : cat === 'chat'
              ? counts.chatThreads
              : cat === 'archive'
                ? counts.archiveRecords
                : cat === 'annotations'
                  ? counts.messageAnnotations
                  : cat === 'preview'
                    ? counts.creativePreviews
                    : cat === 'ai_summaries'
                      ? counts.aiSummaries
                      : cat === 'personal_templates'
                        ? counts.personalTemplates
                        : cat === 'versions'
                          ? counts.creativeVersions
                          : cat === 'references'
                            ? counts.sourceReferences
                            : cat === 'research_library'
                              ? counts.researchRecords
                              : cat === 'journal'
                                ? counts.journalEntries
                                : cat === 'sync_queue'
                                  ? counts.syncQueue
                                  : counts.aiConnections,
      included: hasCatData[cat],
    })),
    includesSecrets: pkg.includesSecrets,
    redactedSecretsCount: 0,
    excludedRuntimeArtifacts: [...EXCLUDED_RUNTIME_ARTIFACTS],
  };
}

function detectIncludesSecrets(bundle: WorkspaceExportBundle): boolean {
  if (bundle.manifest?.includesSecrets) return true;
  if (bundle.aiConnections?.some((c) => Boolean(c.apiKeySecret?.trim()))) return true;
  if (bundle.syncServiceConfig?.authTokenSecret?.trim()) return true;
  return false;
}

export async function parseBackupImportFile(
  file: File,
  language: AppLanguage = 'zh-TW'
): Promise<ParsedBackupPackage> {
  const lower = file.name.toLowerCase();
  const svc = getTranslations(language).services;
  const parseWarnings: string[] = [];

  if (lower.endsWith('.zip')) {
    const zipBytes = new Uint8Array(await file.arrayBuffer());
    const { report: inspection, zip } = await inspectAndOpenZipArchive(zipBytes);
    if (!inspection.ok) {
      const reasons = inspection.securityViolations.map((v) => v.message).join(' ');
      throw new Error(`ZIP backup rejected by security check: ${reasons}`);
    }
    if (!zip) {
      throw new Error(svc.invalidJsonFile);
    }

    const inspectedEntryByPath = new Map(
      inspection.entries.map((entry) => [entry.normalizedPath, entry])
    );

    const jsonFile = zip.file('backup.json');
    if (!jsonFile) {
      throw new Error(svc.zipMissingBackupJson);
    }

    let totalReadBytes = 0;
    const readAssetBlobSafely = async (
      assetKey: string | undefined,
      mimeType: string
    ): Promise<Blob | undefined> => {
      if (!assetKey) return undefined;
      const pathCheck = validateArchiveEntryPath(
        assetKey,
        ZIP_SAFETY_LIMITS.maxFolderDepth
      );
      if (!pathCheck.ok) {
        throw new Error(
          `ZIP backup rejected due to unsafe asset path "${assetKey}": ${pathCheck.message}`
        );
      }
      const entry = zip.file(pathCheck.normalizedPath);
      if (!entry) {
        parseWarnings.push(`Missing ZIP asset: ${assetKey}`);
        return undefined;
      }
      const meta = inspectedEntryByPath.get(pathCheck.normalizedPath);
      const remainingTotal =
        ZIP_SAFETY_LIMITS.maxTotalUncompressedBytes - totalReadBytes;
      if (remainingTotal <= 0) {
        throw new Error(
          'ZIP backup exceeded the maximum allowed total uncompressed size during restoration.'
        );
      }
      const bytes = await readZipEntryBytesSafely(entry, {
        maxFileUncompressedBytes: Math.min(
          ZIP_SAFETY_LIMITS.maxFileUncompressedBytes,
          remainingTotal
        ),
        expectedCompressedSize: meta?.compressedSize,
        expectedMethod: meta?.method,
      });
      totalReadBytes += bytes.byteLength;
      const safeBuffer = bytes.buffer.slice(
        bytes.byteOffset,
        bytes.byteOffset + bytes.byteLength
      ) as ArrayBuffer;
      return new Blob([safeBuffer], {
        type: mimeType || 'application/octet-stream',
      });
    };

    let rawObj: unknown;
    try {
      const jsonMeta = inspectedEntryByPath.get('backup.json');
      const jsonBytes = await readZipEntryBytesSafely(jsonFile, {
        maxFileUncompressedBytes: Math.min(
          ZIP_SAFETY_LIMITS.maxFileUncompressedBytes,
          32 * 1024 * 1024
        ),
        expectedCompressedSize: jsonMeta?.compressedSize,
        expectedMethod: jsonMeta?.method,
      });
      totalReadBytes += jsonBytes.byteLength;
      const jsonText = new TextDecoder('utf-8', { fatal: false }).decode(jsonBytes);
      rawObj = JSON.parse(jsonText);
    } catch (err) {
      if (
        err instanceof Error &&
        (err.message.includes('inflated past') ||
          err.message.includes('compression ratio') ||
          err.message.includes('suspicious metadata') ||
          err.message.includes('zero compressed bytes'))
      ) {
        throw new Error(`ZIP backup rejected by security check: ${err.message}`);
      }
      throw new Error(svc.invalidJsonFile);
    }
    const { bundle, schemaVersion, unsupportedCategories } =
      validateAndNormalizeBundleObject(rawObj, language);

    const canvasItems: CanvasItem[] = await Promise.all(
      (bundle.canvasItems ?? []).map(async (item) => {
        const blob = await readAssetBlobSafely(
          item.blobAssetKey,
          item.mimeType || 'application/octet-stream'
        );
        const { hasBinaryBlob: _h, blobAssetKey: _k, ...rest } = item;
        return { ...rest, blob };
      })
    );

    const chatThreads: ChatThread[] = await Promise.all(
      (bundle.chatThreads ?? []).map(async (thread) => ({
        ...thread,
        messages: await Promise.all(
          (thread.messages ?? []).map(async (msg) => ({
            ...msg,
            attachments: msg.attachments
              ? await Promise.all(
                  msg.attachments.map(async (att) => {
                    const blob = await readAssetBlobSafely(
                      att.blobAssetKey,
                      att.mimeType || 'application/octet-stream'
                    );
                    const { hasBinaryBlob: _h, blobAssetKey: _k, ...rest } = att;
                    return { ...rest, blob };
                  })
                )
              : undefined,
          }))
        ),
      }))
    );

    const creativeCanvases: CreativeCanvasDoc[] = await Promise.all(
      (bundle.creativeCanvases ?? []).map(async (cc) => ({
        ...cc,
        elements: await Promise.all(
          (cc.elements ?? []).map(async (el) => {
            const blob = await readAssetBlobSafely(
              el.blobAssetKey,
              el.mimeType || 'application/octet-stream'
            );
            const { hasBinaryBlob: _h, blobAssetKey: _k, ...rest } = el;
            return { ...rest, blob };
          })
        ),
      }))
    );

    const sourceReferences: SourceReferenceRecord[] = await Promise.all(
      (bundle.sourceReferences ?? []).map(async (ref) => {
        const imageBlob = await readAssetBlobSafely(
          ref.blobAssetKey,
          ref.imageMimeType || 'application/octet-stream'
        );
        const { hasBinaryBlob: _h, blobAssetKey: _k, ...rest } = ref;
        return sanitizeSourceReferenceForRestore(
          { ...rest, imageBlob } as SourceReferenceRecord,
          parseWarnings
        );
      })
    );

    const researchRecords: ResearchRecord[] = await Promise.all(
      (bundle.researchRecords ?? []).map(async (rec) => {
        const attachmentBlob = await readAssetBlobSafely(
          rec.blobAssetKey,
          rec.attachmentMimeType || 'application/octet-stream'
        );
        const { hasBinaryBlob: _h, blobAssetKey: _k, ...rest } = rec;
        return sanitizeResearchRecordForRestore(
          { ...rest, attachmentBlob } as ResearchRecord,
          parseWarnings
        );
      })
    );

    const referenceAssets: ReferenceAssetRecord[] = [];
    for (const asset of bundle.referenceAssets ?? []) {
      const blob = await readAssetBlobSafely(
        asset.blobAssetKey,
        asset.mimeType || 'application/octet-stream'
      );
      const thumbnailBlob = await readAssetBlobSafely(
        asset.thumbnailAssetKey,
        'image/webp'
      );
      if (blob) {
        const {
          hasBinaryBlob: _h,
          blobAssetKey: _k,
          hasThumbnailBlob: _ht,
          thumbnailAssetKey: _kt,
          ...rest
        } = asset;
        referenceAssets.push({ ...rest, blob, thumbnailBlob });
      }
    }

    const migrationBatches =
      bundle.migrationBatches !== undefined
        ? validateMigrationBatches(bundle.migrationBatches, parseWarnings)
        : undefined;

    const creativePreviews: CreativePreviewData[] | undefined =
      Array.isArray(bundle.creativePreviews) && bundle.creativePreviews.length > 0
        ? bundle.creativePreviews
        : bundle.creativePreview
          ? [bundle.creativePreview]
          : undefined;

    const basePkg: Omit<ParsedBackupPackage, 'manifest'> = {
      format: 'zip',
      schemaVersion,
      exportedAt: bundle.exportedAt,
      appVersion: bundle.appVersion,
      sourceWorkspaceMode: bundle.manifest?.sourceWorkspaceMode ?? bundle.workspaceMode,
      includesSecrets: detectIncludesSecrets(bundle),
      unsupportedCategories,
      parseWarnings,
      messySpaces: bundle.messySpaces,
      canvasItems,
      creativeCanvases,
      chatThreads,
      chatFolders: bundle.chatFolders,
      chatTags: bundle.chatTags,
      archiveRecords: bundle.archiveRecords ?? [],
      archiveProjects: bundle.archiveProjects,
      archiveFolders: bundle.archiveFolders,
      archiveTags: bundle.archiveTags,
      creativePreviews,
      creativePreview: bundle.creativePreview ?? creativePreviews?.[0],
      personalTemplates: bundle.personalTemplates,
      aiSummaries: bundle.aiSummaries,
      creativeVersions: bundle.creativeVersions,
      sourceReferences,
      researchRecords: bundle.researchRecords ? researchRecords : undefined,
      referenceAssets: bundle.referenceAssets ? referenceAssets : undefined,
      journalEntries: bundle.journalEntries,
      messageAnnotations: bundle.messageAnnotations,
      aiConnections: bundle.aiConnections as AiConnectionProfile[] | undefined,
      aiFeatureRouting: bundle.aiFeatureRouting,
      appearance: bundle.appearance,
      appLanguage: bundle.appLanguage,
      previewMediaMode: bundle.previewMediaMode,
      versionHistoryConfig: bundle.versionHistoryConfig,
      legalNoticeState: bundle.legalNoticeState,
      syncServiceConfig: bundle.syncServiceConfig as SyncServiceConfig | undefined,
      syncConflicts: bundle.syncConflicts,
      syncQueue: bundle.syncQueue,
      workspaceMode: bundle.workspaceMode,
      migrationBatches,
    };

    return {
      ...basePkg,
      manifest: synthesizeManifestIfMissing(basePkg, bundle.manifest),
    };
  }

  if (lower.endsWith('.txt')) {
    const text = await file.text();
    if (!text.trim()) {
      throw new Error(svc.txtEmptyFile);
    }
    const now = Date.now();
    const note: CanvasItem = {
      id: `canvas_txt_${now}_${Math.random().toString(36).slice(2, 6)}`,
      type: 'long_note',
      title: file.name.replace(/\.txt$/i, ''),
      content: text,
      tone: 'paper',
      x: 110,
      y: 110,
      width: 340,
      height: 280,
      zIndex: 10,
      createdAt: now,
      updatedAt: now,
    };
    const basePkg: Omit<ParsedBackupPackage, 'manifest'> = {
      format: 'txt',
      schemaVersion: 1,
      includesSecrets: false,
      unsupportedCategories: [],
      parseWarnings: [],
      canvasItems: [note],
      chatThreads: [],
      archiveRecords: [],
    };
    return {
      ...basePkg,
      manifest: synthesizeManifestIfMissing(basePkg),
    };
  }

  // JSON format
  const raw = await file.text();
  let rawObj: unknown;
  try {
    rawObj = JSON.parse(raw);
  } catch {
    throw new Error(svc.invalidJsonFile);
  }

  const { bundle, schemaVersion, unsupportedCategories } =
    validateAndNormalizeBundleObject(rawObj, language);

  const blobsMap = bundle.blobs ?? {};
  const decodeBlobSafely = (key: string | undefined): Blob | undefined => {
    if (!key) return undefined;
    const payload = blobsMap[key];
    if (!payload || typeof payload.base64 !== 'string') {
      parseWarnings.push(`Missing JSON blob: ${key}`);
      return undefined;
    }
    try {
      return base64ToBlob(payload.base64, payload.mimeType);
    } catch {
      parseWarnings.push(`Corrupted base64 blob skipped: ${key}`);
      return undefined;
    }
  };

  const canvasItems: CanvasItem[] = (bundle.canvasItems ?? []).map((item) => {
    const blob = decodeBlobSafely(item.blobAssetKey);
    const { hasBinaryBlob: _h, blobAssetKey: _k, ...rest } = item;
    return { ...rest, blob };
  });

  const chatThreads: ChatThread[] = (bundle.chatThreads ?? []).map((thread) => ({
    ...thread,
    messages: (thread.messages ?? []).map((msg) => ({
      ...msg,
      attachments: msg.attachments?.map((att) => {
        const blob = decodeBlobSafely(att.blobAssetKey);
        const { hasBinaryBlob: _h, blobAssetKey: _k, ...rest } = att;
        return { ...rest, blob };
      }),
    })),
  }));

  const creativeCanvases: CreativeCanvasDoc[] = (
    bundle.creativeCanvases ?? []
  ).map((cc) => ({
    ...cc,
    elements: (cc.elements ?? []).map((el) => {
      const blob = decodeBlobSafely(el.blobAssetKey);
      const { hasBinaryBlob: _h, blobAssetKey: _k, ...rest } = el;
      return { ...rest, blob };
    }),
  }));

  const sourceReferences: SourceReferenceRecord[] = (
    bundle.sourceReferences ?? []
  ).map((ref) => {
    const imageBlob = decodeBlobSafely(ref.blobAssetKey);
    const { hasBinaryBlob: _h, blobAssetKey: _k, ...rest } = ref;
    return sanitizeSourceReferenceForRestore(
      { ...rest, imageBlob } as SourceReferenceRecord,
      parseWarnings
    );
  });

  const researchRecords: ResearchRecord[] = (bundle.researchRecords ?? []).map(
    (rec) => {
      const attachmentBlob = decodeBlobSafely(rec.blobAssetKey);
      const { hasBinaryBlob: _h, blobAssetKey: _k, ...rest } = rec;
      return sanitizeResearchRecordForRestore(
        { ...rest, attachmentBlob } as ResearchRecord,
        parseWarnings
      );
    }
  );

  const referenceAssets: ReferenceAssetRecord[] = [];
  for (const asset of bundle.referenceAssets ?? []) {
    const blob = decodeBlobSafely(asset.blobAssetKey);
    const thumbnailBlob = decodeBlobSafely(asset.thumbnailAssetKey);
    if (blob) {
      const {
        hasBinaryBlob: _h,
        blobAssetKey: _k,
        hasThumbnailBlob: _ht,
        thumbnailAssetKey: _kt,
        ...rest
      } = asset;
      referenceAssets.push({ ...rest, blob, thumbnailBlob });
    }
  }

  const migrationBatches =
    bundle.migrationBatches !== undefined
      ? validateMigrationBatches(bundle.migrationBatches, parseWarnings)
      : undefined;

  const creativePreviews: CreativePreviewData[] | undefined =
    Array.isArray(bundle.creativePreviews) && bundle.creativePreviews.length > 0
      ? bundle.creativePreviews
      : bundle.creativePreview
        ? [bundle.creativePreview]
        : undefined;

  const basePkg: Omit<ParsedBackupPackage, 'manifest'> = {
    format: 'json',
    schemaVersion,
    exportedAt: bundle.exportedAt,
    appVersion: bundle.appVersion,
    sourceWorkspaceMode: bundle.manifest?.sourceWorkspaceMode ?? bundle.workspaceMode,
    includesSecrets: detectIncludesSecrets(bundle),
    unsupportedCategories,
    parseWarnings,
    messySpaces: bundle.messySpaces,
    canvasItems,
    creativeCanvases,
    chatThreads,
    chatFolders: bundle.chatFolders,
    chatTags: bundle.chatTags,
    archiveRecords: bundle.archiveRecords ?? [],
    archiveProjects: bundle.archiveProjects,
    archiveFolders: bundle.archiveFolders,
    archiveTags: bundle.archiveTags,
    creativePreviews,
    creativePreview: bundle.creativePreview ?? creativePreviews?.[0],
    personalTemplates: bundle.personalTemplates,
    aiSummaries: bundle.aiSummaries,
    creativeVersions: bundle.creativeVersions,
    sourceReferences,
    researchRecords: bundle.researchRecords ? researchRecords : undefined,
    referenceAssets: bundle.referenceAssets ? referenceAssets : undefined,
    journalEntries: bundle.journalEntries,
    messageAnnotations: bundle.messageAnnotations,
    aiConnections: bundle.aiConnections as AiConnectionProfile[] | undefined,
    aiFeatureRouting: bundle.aiFeatureRouting,
    appearance: bundle.appearance,
    appLanguage: bundle.appLanguage,
    previewMediaMode: bundle.previewMediaMode,
    versionHistoryConfig: bundle.versionHistoryConfig,
    legalNoticeState: bundle.legalNoticeState,
    syncServiceConfig: bundle.syncServiceConfig as SyncServiceConfig | undefined,
    syncConflicts: bundle.syncConflicts,
    syncQueue: bundle.syncQueue,
    workspaceMode: bundle.workspaceMode,
    migrationBatches,
  };

  return {
    ...basePkg,
    manifest: synthesizeManifestIfMissing(basePkg, bundle.manifest),
  };
}

// ---------------------------------------------------------------------------
// Pre-Restore Conflict & Reference Inspection
// ---------------------------------------------------------------------------

export interface BackupConflictReport {
  totalIncoming: number;
  totalNew: number;
  totalConflicts: number;
  byCategory: Record<string, { incoming: number; conflicts: number }>;
  referenceWarnings: string[];
}

export async function inspectBackupConflicts(
  pkg: ParsedBackupPackage,
  adapter: BackupStorageAdapter = defaultStorageAdapter
): Promise<BackupConflictReport> {
  const existing = await adapter.readAll();
  const byCategory: Record<string, { incoming: number; conflicts: number }> = {};
  const referenceWarnings: string[] = [];

  const tally = (
    name: string,
    incoming: Array<{ id?: string }> | undefined,
    existingList: Array<{ id: string }>
  ) => {
    const arr = incoming ?? [];
    if (arr.length === 0) return;
    const idSet = new Set(existingList.map((e) => e.id));
    let conflicts = 0;
    for (const item of arr) {
      if (item?.id && idSet.has(item.id)) conflicts += 1;
    }
    byCategory[name] = { incoming: arr.length, conflicts };
  };

  tally('messySpaces', pkg.messySpaces, existing.messySpaces);
  tally('canvasItems', pkg.canvasItems, existing.canvasItems);
  tally('creativeCanvases', pkg.creativeCanvases, existing.creativeCanvases);
  tally('chatThreads', pkg.chatThreads, existing.chatThreads);
  tally('archiveRecords', pkg.archiveRecords, existing.archiveRecords);
  tally(
    'creativePreviews',
    pkg.creativePreviews ?? (pkg.creativePreview ? [pkg.creativePreview] : []),
    existing.creativePreviews
  );
  tally('aiSummaries', pkg.aiSummaries, existing.aiSummaries);
  tally('personalTemplates', pkg.personalTemplates, existing.personalTemplates);
  tally('creativeVersions', pkg.creativeVersions, existing.creativeVersions);
  tally('sourceReferences', pkg.sourceReferences, existing.sourceReferences);
  tally('researchRecords', pkg.researchRecords, existing.researchRecords ?? []);
  tally('referenceAssets', pkg.referenceAssets, existing.referenceAssets ?? []);
  tally('journalEntries', pkg.journalEntries, existing.journalEntries);
  tally('messageAnnotations', pkg.messageAnnotations, existing.messageAnnotations);
  tally('aiConnections', pkg.aiConnections, existing.aiConnections);
  tally('syncQueue', pkg.syncQueue, existing.syncQueue);

  // Check dangling references (informational warnings — never auto-deletes)
  const knownSpaceIds = new Set([
    ...existing.messySpaces.map((s) => s.id),
    ...(pkg.messySpaces ?? []).map((s) => s.id),
  ]);
  for (const item of pkg.canvasItems) {
    if (item.spaceId && !knownSpaceIds.has(item.spaceId)) {
      referenceWarnings.push(`Canvas item "${item.title || item.id}" references missing space "${item.spaceId}".`);
    }
  }

  const knownThreadIds = new Set([
    ...existing.chatThreads.map((t) => t.id),
    ...pkg.chatThreads.map((t) => t.id),
  ]);
  const knownArchiveIds = new Set([
    ...existing.archiveRecords.map((a) => a.id),
    ...pkg.archiveRecords.map((a) => a.id),
  ]);
  for (const ann of pkg.messageAnnotations ?? []) {
    if (ann.targetKind === 'chat_message' && !knownThreadIds.has(ann.containerId)) {
      referenceWarnings.push(`Annotation "${ann.id}" references missing chat thread "${ann.containerId}".`);
    }
    if (ann.targetKind === 'archive_message' && !knownArchiveIds.has(ann.containerId)) {
      referenceWarnings.push(`Annotation "${ann.id}" references missing archive record "${ann.containerId}".`);
    }
  }

  let totalIncoming = 0;
  let totalConflicts = 0;
  for (const entry of Object.values(byCategory)) {
    totalIncoming += entry.incoming;
    totalConflicts += entry.conflicts;
  }

  return {
    totalIncoming,
    totalNew: Math.max(0, totalIncoming - totalConflicts),
    totalConflicts,
    byCategory,
    referenceWarnings,
  };
}

// ---------------------------------------------------------------------------
// Mode-Independent, Atomic Backup Restore
// ---------------------------------------------------------------------------

export interface ApplyImportSelection {
  selectedSpaceIds?: string[];
  selectedCanvasIds: string[];
  selectedCreativeCanvasIds?: string[];
  selectedThreadIds: string[];
  selectedArchiveIds: string[];
  selectedPreviewIds?: string[];
  selectedPersonalTemplateIds?: string[];
  selectedVersionIds?: string[];
  selectedReferenceIds?: string[];
  selectedResearchIds?: string[];
  selectedJournalIds?: string[];
  includePreview: boolean;
  includeAiSummaries?: boolean;
  includeAnnotations?: boolean;
  includeSyncQueue?: boolean;
  includeSettings: boolean;
  conflictStrategy: ImportConflictStrategy;
}

export interface ImportSummaryReport {
  added: number;
  updated: number;
  skipped: number;
  secretsPreservedLocalCount: number;
  workspaceModeUnchanged: true;
  warnings: string[];
}

function hasValidId(record: unknown): record is { id: string } {
  return Boolean(
    record &&
      typeof record === 'object' &&
      typeof (record as { id?: unknown }).id === 'string' &&
      (record as { id: string }).id.trim().length > 0
  );
}

/**
 * Restores a validated backup package into IndexedDB inside a single atomic
 * multi-store transaction.
 * - Completely independent of active workspace mode.
 * - Never changes the user's active workspace mode.
 * - Never grants or widens Buddy Read Permissions.
 * - Never triggers AI requests.
 * - Never overwrites existing records unless explicitly chosen by conflictStrategy.
 */
export async function applyBackupImportPackage(
  pkg: ParsedBackupPackage,
  selection: ApplyImportSelection,
  adapter: BackupStorageAdapter = defaultStorageAdapter
): Promise<ImportSummaryReport> {
  const existing = await adapter.readAll();
  const meta = existing.appMetaEntries ?? [];
  const existingChatFolders = getMetaValue<ChatFolder[]>(meta, 'chat_folders') ?? [];
  const existingChatTags = getMetaValue<ChatTag[]>(meta, 'chat_tags') ?? [];
  const existingArchiveProjects = getMetaValue<ArchiveProject[]>(meta, 'archive_projects') ?? [];
  const existingArchiveFolders = getMetaValue<ArchiveFolder[]>(meta, 'archive_folders') ?? [];
  const existingArchiveTags = getMetaValue<ArchiveTag[]>(meta, 'archive_tags') ?? [];
  const existingLanguage = getMetaValue<AppLanguage>(meta, 'app_language') ?? 'zh-TW';
  const existingSyncConfig = getMetaValue<SyncServiceConfig>(meta, 'sync_service_config');

  const writes: RawStoreWrite[] = [];
  const report: ImportSummaryReport = {
    added: 0,
    updated: 0,
    skipped: 0,
    secretsPreservedLocalCount: 0,
    workspaceModeUnchanged: true,
    warnings: [...(pkg.parseWarnings ?? [])],
  };

  const existingSpaceMap = new Map(existing.messySpaces.map((s) => [s.id, s]));
  const existingCanvasMap = new Map(existing.canvasItems.map((i) => [i.id, i]));
  const existingCreativeMap = new Map(existing.creativeCanvases.map((cc) => [cc.id, cc]));
  const existingThreadMap = new Map(existing.chatThreads.map((t) => [t.id, t]));
  const existingArchiveMap = new Map(existing.archiveRecords.map((a) => [a.id, a]));

  // 0. Messy Spaces
  if (pkg.messySpaces?.length) {
    const allowedSpaceIds = selection.selectedSpaceIds
      ? new Set(selection.selectedSpaceIds)
      : null;
    for (const sp of pkg.messySpaces) {
      if (!hasValidId(sp)) {
        report.warnings.push('Skipped invalid MessySpace record missing id.');
        continue;
      }
      if (allowedSpaceIds && !allowedSpaceIds.has(sp.id)) continue;
      const prev = existingSpaceMap.get(sp.id);
      if (!prev) {
        writes.push({ storeName: STORES.SPACES, record: sp });
        report.added++;
      } else if (selection.conflictStrategy === 'skip') {
        report.skipped++;
      } else if (selection.conflictStrategy === 'replace') {
        writes.push({ storeName: STORES.SPACES, record: sp });
        report.updated++;
      } else if ((sp.updatedAt ?? 0) > (prev.updatedAt ?? 0)) {
        writes.push({ storeName: STORES.SPACES, record: { ...prev, ...sp } });
        report.updated++;
      } else {
        report.skipped++;
      }
    }
  }

  // 1. Canvas Items (preserves prev.buddyAccess on merge — never widens permissions!)
  const allowedCanvasIds = new Set(selection.selectedCanvasIds);
  for (const item of pkg.canvasItems) {
    if (!hasValidId(item)) {
      report.warnings.push('Skipped invalid CanvasItem record missing id.');
      continue;
    }
    if (!allowedCanvasIds.has(item.id)) continue;
    const prev = existingCanvasMap.get(item.id);
    if (!prev) {
      writes.push({ storeName: STORES.CANVAS, record: item });
      report.added++;
    } else if (selection.conflictStrategy === 'skip') {
      report.skipped++;
    } else if (selection.conflictStrategy === 'replace') {
      writes.push({ storeName: STORES.CANVAS, record: item });
      report.updated++;
    } else if ((item.updatedAt ?? 0) > (prev.updatedAt ?? 0)) {
      writes.push({
        storeName: STORES.CANVAS,
        record: {
          ...prev,
          ...item,
          blob: item.blob ?? prev.blob,
          buddyAccess: prev.buddyAccess ?? item.buddyAccess,
          updatedAt: Math.max(prev.updatedAt, item.updatedAt),
        },
      });
      report.updated++;
    } else {
      report.skipped++;
    }
  }

  // 1b. Creative Canvases (respects selectedCreativeCanvasIds when provided)
  if (pkg.creativeCanvases?.length) {
    const allowedCcIds = selection.selectedCreativeCanvasIds
      ? new Set(selection.selectedCreativeCanvasIds)
      : null;
    for (const cc of pkg.creativeCanvases) {
      if (!hasValidId(cc)) {
        report.warnings.push('Skipped invalid CreativeCanvas record missing id.');
        continue;
      }
      if (allowedCcIds && !allowedCcIds.has(cc.id)) continue;
      const prev = existingCreativeMap.get(cc.id);
      if (!prev) {
        writes.push({ storeName: STORES.CREATIVE_CANVASES, record: cc });
        report.added++;
      } else if (selection.conflictStrategy === 'skip') {
        report.skipped++;
      } else if (selection.conflictStrategy === 'replace') {
        writes.push({ storeName: STORES.CREATIVE_CANVASES, record: cc });
        report.updated++;
      } else if ((cc.updatedAt ?? 0) > (prev.updatedAt ?? 0)) {
        const prevBlobs = new Map(
          prev.elements.filter((el) => el.blob).map((el) => [el.id, el.blob])
        );
        writes.push({
          storeName: STORES.CREATIVE_CANVASES,
          record: {
            ...cc,
            buddyAccess: prev.buddyAccess ?? cc.buddyAccess,
            elements: cc.elements.map((el) => ({
              ...el,
              blob: el.blob ?? prevBlobs.get(el.id),
            })),
          },
        });
        report.updated++;
      } else {
        report.skipped++;
      }
    }
  }

  // 2. Chat with Buddies Threads (preserves permissions & deduplicates messages on merge)
  const allowedThreadIds = new Set(selection.selectedThreadIds);
  for (const thread of pkg.chatThreads) {
    if (!hasValidId(thread)) {
      report.warnings.push('Skipped invalid ChatThread record missing id.');
      continue;
    }
    if (!allowedThreadIds.has(thread.id)) continue;
    const prev = existingThreadMap.get(thread.id);
    if (!prev) {
      writes.push({ storeName: STORES.THREADS, record: thread });
      report.added++;
    } else if (selection.conflictStrategy === 'skip') {
      report.skipped++;
    } else if (selection.conflictStrategy === 'replace') {
      writes.push({ storeName: STORES.THREADS, record: thread });
      report.updated++;
    } else {
      const seenMsgIds = new Set(prev.messages.map((m) => m.id));
      const newMsgs = thread.messages.filter((m) => !seenMsgIds.has(m.id));
      if (newMsgs.length === 0 && (thread.updatedAt ?? 0) <= (prev.updatedAt ?? 0)) {
        report.skipped++;
      } else {
        const mergedMessages = [...prev.messages, ...newMsgs].sort(
          (a, b) => a.createdAt - b.createdAt
        );
        writes.push({
          storeName: STORES.THREADS,
          record: {
            ...prev,
            messages: mergedMessages,
            buddyAccess: prev.buddyAccess ?? thread.buddyAccess,
            updatedAt: Math.max(prev.updatedAt, thread.updatedAt),
          },
        });
        report.updated++;
      }
    }
  }

  // 2b. Buddy Chat Folders & Tags
  if (allowedThreadIds.size > 0 && pkg.chatFolders?.length) {
    const existingIds = new Set(existingChatFolders.map((f) => f.id));
    const merged = [
      ...existingChatFolders,
      ...pkg.chatFolders.filter((f) => hasValidId(f) && !existingIds.has(f.id)),
    ];
    writes.push({ storeName: STORES.META, record: { key: 'chat_folders', value: merged } });
  }
  if (allowedThreadIds.size > 0 && pkg.chatTags?.length) {
    const existingIds = new Set(existingChatTags.map((tg) => tg.id));
    const merged = [
      ...existingChatTags,
      ...pkg.chatTags.filter((tg) => hasValidId(tg) && !existingIds.has(tg.id)),
    ];
    writes.push({ storeName: STORES.META, record: { key: 'chat_tags', value: merged } });
  }

  // 3a. Merge Archive Projects (dedup by id OR sourcePlatform + sourceProjectId)
  const mergedArchiveProjects = [...existingArchiveProjects];
  const remappedProjectIds = new Map<string, string>();
  const allowedArchiveIds = new Set(selection.selectedArchiveIds);
  let archiveProjectsDirty = false;
  if (allowedArchiveIds.size > 0 && pkg.archiveProjects?.length) {
    const existingIds = new Set(mergedArchiveProjects.map((p) => p.id));
    for (const incomingProj of pkg.archiveProjects) {
      if (!hasValidId(incomingProj)) continue;
      if (existingIds.has(incomingProj.id)) continue;
      const bySource = incomingProj.sourceProjectId
        ? mergedArchiveProjects.find(
            (p) =>
              p.sourceProjectId === incomingProj.sourceProjectId &&
              (!p.sourcePlatform ||
                !incomingProj.sourcePlatform ||
                p.sourcePlatform === incomingProj.sourcePlatform)
          )
        : undefined;
      if (bySource) {
        remappedProjectIds.set(incomingProj.id, bySource.id);
        continue;
      }
      mergedArchiveProjects.push(incomingProj);
      existingIds.add(incomingProj.id);
      archiveProjectsDirty = true;
    }
  }

  // 3b. External AI Archive Records
  const selectedIncomingArchive = pkg.archiveRecords
    .filter((rec) => hasValidId(rec) && allowedArchiveIds.has(rec.id))
    .map((rec) =>
      rec.projectId && remappedProjectIds.has(rec.projectId)
        ? { ...rec, projectId: remappedProjectIds.get(rec.projectId)! }
        : rec
    );
  const archiveResolution = resolveAndAssignArchiveProjects({
    records: selectedIncomingArchive,
    existingProjects: mergedArchiveProjects,
    language: existingLanguage,
    assignmentMode: 'migrated',
  });
  if (archiveProjectsDirty || archiveResolution.projectsChanged) {
    writes.push({
      storeName: STORES.META,
      record: { key: 'archive_projects', value: archiveResolution.projects },
    });
  }

  for (const rec of archiveResolution.records) {
    const prev = existingArchiveMap.get(rec.id);
    if (!prev) {
      writes.push({ storeName: STORES.ARCHIVE, record: rec });
      report.added++;
    } else if (selection.conflictStrategy === 'skip') {
      report.skipped++;
    } else if (selection.conflictStrategy === 'replace') {
      writes.push({ storeName: STORES.ARCHIVE, record: rec });
      report.updated++;
    } else if ((rec.updatedAt ?? 0) > (prev.updatedAt ?? 0) || prev.rawMessages.length === 0) {
      writes.push({
        storeName: STORES.ARCHIVE,
        record: {
          ...prev,
          ...rec,
          rawMessages: prev.rawMessages.length > 0 ? prev.rawMessages : rec.rawMessages,
          raw_json: prev.raw_json ?? rec.raw_json,
          userNotes: prev.userNotes || rec.userNotes,
          buddyAccess: prev.buddyAccess ?? rec.buddyAccess,
        },
      });
      report.updated++;
    } else {
      report.skipped++;
    }
  }

  if (allowedArchiveIds.size > 0 && pkg.archiveFolders?.length) {
    const existingIds = new Set(existingArchiveFolders.map((f) => f.id));
    const merged = [
      ...existingArchiveFolders,
      ...pkg.archiveFolders
        .filter((f) => hasValidId(f) && !existingIds.has(f.id))
        .map((f) =>
          f.projectId && remappedProjectIds.has(f.projectId)
            ? { ...f, projectId: remappedProjectIds.get(f.projectId)! }
            : f
        ),
    ];
    writes.push({ storeName: STORES.META, record: { key: 'archive_folders', value: merged } });
  }
  if (allowedArchiveIds.size > 0 && pkg.archiveTags?.length) {
    const existingIds = new Set(existingArchiveTags.map((tg) => tg.id));
    const merged = [
      ...existingArchiveTags,
      ...pkg.archiveTags.filter((tg) => hasValidId(tg) && !existingIds.has(tg.id)),
    ];
    writes.push({ storeName: STORES.META, record: { key: 'archive_tags', value: merged } });
  }

  // 4. Creative Previews
  const previewsToImport =
    pkg.creativePreviews && pkg.creativePreviews.length > 0
      ? pkg.creativePreviews
      : pkg.creativePreview
        ? [pkg.creativePreview]
        : [];
  if (selection.includePreview && previewsToImport.length > 0) {
    const existingPreviewMap = new Map(existing.creativePreviews.map((pv) => [pv.id, pv]));
    const allowedPreviewIds = selection.selectedPreviewIds
      ? new Set(selection.selectedPreviewIds)
      : null;

    for (const incomingPreview of previewsToImport) {
      if (!hasValidId(incomingPreview)) continue;
      if (allowedPreviewIds && !allowedPreviewIds.has(incomingPreview.id)) continue;
      const prev = existingPreviewMap.get(incomingPreview.id);
      if (!prev) {
        writes.push({ storeName: STORES.PREVIEW, record: incomingPreview });
        report.added++;
      } else if (selection.conflictStrategy === 'skip') {
        report.skipped++;
      } else if (selection.conflictStrategy === 'replace') {
        writes.push({ storeName: STORES.PREVIEW, record: incomingPreview });
        report.updated++;
      } else if ((incomingPreview.updatedAt ?? 0) > (prev.updatedAt ?? 0)) {
        writes.push({
          storeName: STORES.PREVIEW,
          record: {
            ...prev,
            conceptTitle: prev.conceptTitle || incomingPreview.conceptTitle,
            conceptSummary: prev.conceptSummary || incomingPreview.conceptSummary,
            fragments:
              prev.fragments.length >= incomingPreview.fragments.length
                ? prev.fragments
                : incomingPreview.fragments,
            customSections:
              (prev.customSections?.length ?? 0) >=
              (incomingPreview.customSections?.length ?? 0)
                ? prev.customSections
                : incomingPreview.customSections,
            updatedAt: Math.max(prev.updatedAt, incomingPreview.updatedAt),
          },
        });
        report.updated++;
      } else {
        report.skipped++;
      }
    }
  }

  // 4a. AI Summaries (independent toggle, falls back to includePreview for backward compatibility)
  const shouldImportSummaries = selection.includeAiSummaries ?? selection.includePreview;
  if (shouldImportSummaries && pkg.aiSummaries?.length) {
    const existingSummaryMap = new Map(existing.aiSummaries.map((s) => [s.id, s]));
    for (const summary of pkg.aiSummaries) {
      if (!hasValidId(summary)) continue;
      const prev = existingSummaryMap.get(summary.id);
      if (!prev) {
        writes.push({ storeName: STORES.AI_SUMMARIES, record: summary });
        report.added++;
      } else if (selection.conflictStrategy === 'skip') {
        report.skipped++;
      } else if (selection.conflictStrategy === 'replace') {
        writes.push({ storeName: STORES.AI_SUMMARIES, record: summary });
        report.updated++;
      } else if (!prev.isUserEdited && (summary.updatedAt ?? 0) > (prev.updatedAt ?? 0)) {
        writes.push({ storeName: STORES.AI_SUMMARIES, record: summary });
        report.updated++;
      } else {
        report.skipped++;
      }
    }
  }

  // 4b. Creative Version Snapshots
  if (pkg.creativeVersions?.length) {
    const existingVersionMap = new Map(existing.creativeVersions.map((v) => [v.id, v]));
    const allowedIds = selection.selectedVersionIds
      ? new Set(selection.selectedVersionIds)
      : null;
    for (const version of pkg.creativeVersions) {
      if (!hasValidId(version)) continue;
      if (allowedIds && !allowedIds.has(version.id)) continue;
      const prev = existingVersionMap.get(version.id);
      if (!prev) {
        writes.push({ storeName: STORES.CREATIVE_VERSIONS, record: version });
        report.added++;
      } else if (selection.conflictStrategy === 'skip') {
        report.skipped++;
      } else if (selection.conflictStrategy === 'replace') {
        writes.push({ storeName: STORES.CREATIVE_VERSIONS, record: version });
        report.updated++;
      } else {
        report.skipped++;
      }
    }
  }

  // 4c. Source & Reference Tracker Records
  if (pkg.sourceReferences?.length) {
    const existingRefMap = new Map(existing.sourceReferences.map((r) => [r.id, r]));
    const allowedIds = selection.selectedReferenceIds
      ? new Set(selection.selectedReferenceIds)
      : null;
    for (const rawRef of pkg.sourceReferences) {
      if (!hasValidId(rawRef)) continue;
      if (allowedIds && !allowedIds.has(rawRef.id)) continue;
      const ref = sanitizeSourceReferenceForRestore(rawRef, report.warnings);
      const prev = existingRefMap.get(ref.id);
      if (!prev) {
        writes.push({ storeName: STORES.SOURCE_REFERENCES, record: ref });
        report.added++;
      } else if (selection.conflictStrategy === 'skip') {
        report.skipped++;
      } else if (selection.conflictStrategy === 'replace') {
        writes.push({ storeName: STORES.SOURCE_REFERENCES, record: ref });
        report.updated++;
      } else if ((ref.updatedAt ?? 0) > (prev.updatedAt ?? 0)) {
        writes.push({
          storeName: STORES.SOURCE_REFERENCES,
          record: sanitizeSourceReferenceForRestore(
            {
              ...prev,
              ...ref,
              dateAdded: prev.dateAdded ?? ref.dateAdded,
              imageBlob: ref.imageBlob ?? prev.imageBlob,
              notes: prev.notes || ref.notes,
              updatedAt: ref.updatedAt,
            },
            report.warnings
          ),
        });
        report.updated++;
      } else if (
        (ref.updatedAt ?? 0) === (prev.updatedAt ?? 0) &&
        ref.migrationProvenance &&
        ref.migrationProvenance.migratedAt >
          (prev.migrationProvenance?.migratedAt ?? -1)
      ) {
        // Newer migration provenance without altering original dateAdded/updatedAt (Q4)
        writes.push({
          storeName: STORES.SOURCE_REFERENCES,
          record: sanitizeSourceReferenceForRestore(
            {
              ...prev,
              linkedResearchRecordId:
                ref.linkedResearchRecordId ?? prev.linkedResearchRecordId,
              migrationProvenance: ref.migrationProvenance,
              migratedExtras: ref.migratedExtras ?? prev.migratedExtras,
              dateAdded: prev.dateAdded,
              updatedAt: prev.updatedAt,
            },
            report.warnings
          ),
        });
        report.updated++;
      } else {
        report.skipped++;
      }
    }
  }

  // 4c-2. Shared Content-Addressed Reference Assets (idempotent by ID)
  if (pkg.referenceAssets?.length) {
    const existingAssetMap = new Map(
      (existing.referenceAssets ?? []).map((a) => [a.id, a])
    );
    for (const asset of pkg.referenceAssets) {
      if (!hasValidId(asset) || !asset.blob) continue;
      if (!existingAssetMap.has(asset.id)) {
        writes.push({ storeName: STORES.REFERENCE_ASSETS, record: asset });
      } else if (selection.conflictStrategy === 'replace') {
        writes.push({ storeName: STORES.REFERENCE_ASSETS, record: asset });
      }
    }
  }

  // 4c-3. AI Mode Research Library Records
  if (pkg.researchRecords?.length) {
    const existingResearchMap = new Map(
      (existing.researchRecords ?? []).map((r) => [r.id, r])
    );
    const allowedIds = selection.selectedResearchIds
      ? new Set(selection.selectedResearchIds)
      : null;
    for (const rawRec of pkg.researchRecords) {
      if (!hasValidId(rawRec)) continue;
      if (allowedIds && !allowedIds.has(rawRec.id)) continue;
      const rec = sanitizeResearchRecordForRestore(rawRec, report.warnings);
      const prev = existingResearchMap.get(rec.id);
      if (!prev) {
        writes.push({ storeName: STORES.RESEARCH_RECORDS, record: rec });
        report.added++;
      } else if (selection.conflictStrategy === 'skip') {
        report.skipped++;
      } else if (selection.conflictStrategy === 'replace') {
        writes.push({
          storeName: STORES.RESEARCH_RECORDS,
          record: {
            ...rec,
            buddyAccess: mergeResearchBuddyAccessNonWidening(
              prev.buddyAccess,
              rec.buddyAccess,
              report.warnings
            ),
          },
        });
        report.updated++;
      } else if ((rec.updatedAt ?? 0) > (prev.updatedAt ?? 0)) {
        writes.push({
          storeName: STORES.RESEARCH_RECORDS,
          record: sanitizeResearchRecordForRestore(
            {
              ...prev,
              ...rec,
              dateAdded: prev.dateAdded ?? rec.dateAdded,
              attachmentBlob: rec.attachmentBlob ?? prev.attachmentBlob,
              userNotes: prev.userNotes || rec.userNotes,
              // Never silently widen existing Research Library Buddy permissions on merge
              buddyAccess: mergeResearchBuddyAccessNonWidening(
                prev.buddyAccess,
                rec.buddyAccess,
                report.warnings
              ),
              updatedAt: rec.updatedAt,
            },
            report.warnings
          ),
        });
        report.updated++;
      } else if (
        (rec.updatedAt ?? 0) === (prev.updatedAt ?? 0) &&
        rec.migrationProvenance &&
        rec.migrationProvenance.migratedAt >
          (prev.migrationProvenance?.migratedAt ?? -1)
      ) {
        // Newer migration provenance without altering original dateAdded/updatedAt (Q4)
        // and without widening Buddy permissions
        writes.push({
          storeName: STORES.RESEARCH_RECORDS,
          record: sanitizeResearchRecordForRestore(
            {
              ...prev,
              linkedSourceReferenceId:
                rec.linkedSourceReferenceId ?? prev.linkedSourceReferenceId,
              migrationProvenance: rec.migrationProvenance,
              migratedExtras: rec.migratedExtras ?? prev.migratedExtras,
              buddyAccess: mergeResearchBuddyAccessNonWidening(
                prev.buddyAccess,
                rec.buddyAccess,
                report.warnings
              ),
              dateAdded: prev.dateAdded,
              updatedAt: prev.updatedAt,
            },
            report.warnings
          ),
        });
        report.updated++;
      } else {
        report.skipped++;
      }
    }
  }

  // 4c-4. Migration History Batches in appMeta (Q8: retained until user explicitly clears)
  if (pkg.migrationBatches?.length) {
    const existingBatches = validateMigrationBatches(
      getMetaValue<unknown>(meta, MIGRATION_BATCHES_META_KEY)
    );
    const incomingBatches = validateMigrationBatches(
      pkg.migrationBatches,
      report.warnings
    );
    if (incomingBatches.length > 0) {
      const mergedMap = new Map<string, MigrationBatchRecord>();
      for (const b of existingBatches) mergedMap.set(b.id, b);
      let changed = false;
      for (const b of incomingBatches) {
        if (!mergedMap.has(b.id)) {
          mergedMap.set(b.id, b);
          changed = true;
        } else if (selection.conflictStrategy === 'replace') {
          mergedMap.set(b.id, b);
          changed = true;
        }
      }
      if (changed) {
        writes.push({
          storeName: STORES.META,
          record: {
            key: MIGRATION_BATCHES_META_KEY,
            value: Array.from(mergedMap.values()),
          },
        });
      }
    }
  }

  // 4d. Manual Creative Process Journal Entries
  if (pkg.journalEntries?.length) {
    const existingJournalMap = new Map(existing.journalEntries.map((j) => [j.id, j]));
    const allowedIds = selection.selectedJournalIds
      ? new Set(selection.selectedJournalIds)
      : null;
    for (const entry of pkg.journalEntries) {
      if (!hasValidId(entry)) continue;
      if (allowedIds && !allowedIds.has(entry.id)) continue;
      const prev = existingJournalMap.get(entry.id);
      if (!prev) {
        writes.push({ storeName: STORES.JOURNAL_ENTRIES, record: entry });
        report.added++;
      } else if (selection.conflictStrategy === 'skip') {
        report.skipped++;
      } else if (selection.conflictStrategy === 'replace') {
        writes.push({ storeName: STORES.JOURNAL_ENTRIES, record: entry });
        report.updated++;
      } else if ((entry.updatedAt ?? 0) > (prev.updatedAt ?? 0)) {
        writes.push({ storeName: STORES.JOURNAL_ENTRIES, record: entry });
        report.updated++;
      } else {
        report.skipped++;
      }
    }
  }

  // 4e. Private Personal Templates
  if (pkg.personalTemplates?.length) {
    const existingTplMap = new Map(existing.personalTemplates.map((tp) => [tp.id, tp]));
    const allowedTplIds = selection.selectedPersonalTemplateIds
      ? new Set(selection.selectedPersonalTemplateIds)
      : null;
    for (const tpl of pkg.personalTemplates) {
      if (!hasValidId(tpl)) continue;
      if (allowedTplIds && !allowedTplIds.has(tpl.id)) continue;
      const prev = existingTplMap.get(tpl.id);
      if (!prev) {
        writes.push({
          storeName: STORES.PERSONAL_TEMPLATES,
          record: { ...tpl, isPrivateLocal: true },
        });
        report.added++;
      } else if (selection.conflictStrategy === 'skip') {
        report.skipped++;
      } else if (
        selection.conflictStrategy === 'replace' ||
        (tpl.updatedAt ?? 0) > (prev.updatedAt ?? 0)
      ) {
        writes.push({
          storeName: STORES.PERSONAL_TEMPLATES,
          record: { ...tpl, isPrivateLocal: true },
        });
        report.updated++;
      } else {
        report.skipped++;
      }
    }
  }

  // 4f. Message Annotations (mode-independent; keeps exact visibilityMode & buddyAccess)
  const shouldImportAnnotations = selection.includeAnnotations ?? true;
  if (shouldImportAnnotations && pkg.messageAnnotations?.length) {
    const existingAnnMap = new Map(existing.messageAnnotations.map((a) => [a.id, a]));
    const existingThreadIds = new Set(existing.chatThreads.map((t) => t.id));
    const existingArchiveIds = new Set(existing.archiveRecords.map((a) => a.id));

    for (const ann of pkg.messageAnnotations) {
      if (!hasValidId(ann)) continue;
      const containerSelected =
        (ann.targetKind === 'chat_message' &&
          (allowedThreadIds.has(ann.containerId) || existingThreadIds.has(ann.containerId))) ||
        (ann.targetKind === 'archive_message' &&
          (allowedArchiveIds.has(ann.containerId) || existingArchiveIds.has(ann.containerId)));
      if (!containerSelected) continue;
      const prev = existingAnnMap.get(ann.id);
      if (!prev) {
        writes.push({ storeName: STORES.MESSAGE_ANNOTATIONS, record: ann });
        report.added++;
      } else if (selection.conflictStrategy === 'skip') {
        report.skipped++;
      } else if (selection.conflictStrategy === 'replace') {
        writes.push({ storeName: STORES.MESSAGE_ANNOTATIONS, record: ann });
        report.updated++;
      } else if ((ann.updatedAt ?? 0) > (prev.updatedAt ?? 0)) {
        writes.push({
          storeName: STORES.MESSAGE_ANNOTATIONS,
          record: {
            ...ann,
            visibilityMode: prev.visibilityMode ?? ann.visibilityMode,
            buddyAccess: prev.buddyAccess ?? ann.buddyAccess,
          },
        });
        report.updated++;
      } else {
        report.skipped++;
      }
    }
  }

  // 4g. Sync Queue entries (optional; never alters user records)
  if (selection.includeSyncQueue && pkg.syncQueue?.length) {
    const existingQueueMap = new Map(existing.syncQueue.map((q) => [q.id, q]));
    for (const entry of pkg.syncQueue) {
      if (!hasValidId(entry)) continue;
      const prev = existingQueueMap.get(entry.id);
      if (!prev) {
        writes.push({ storeName: STORES.SYNC_QUEUE, record: entry });
        report.added++;
      } else if (selection.conflictStrategy === 'skip') {
        report.skipped++;
      } else if (selection.conflictStrategy === 'replace' || (entry.updatedAt ?? 0) > (prev.updatedAt ?? 0)) {
        writes.push({ storeName: STORES.SYNC_QUEUE, record: entry });
        report.updated++;
      } else {
        report.skipped++;
      }
    }
  }

  // 5. Settings & Portable Metadata
  // CRITICAL: Restore NEVER automatically switches active workspaceMode!
  if (selection.includeSettings) {
    if (pkg.aiConnections?.length) {
      const existingConnMap = new Map(existing.aiConnections.map((c) => [c.id, c]));
      for (const conn of pkg.aiConnections) {
        if (!hasValidId(conn)) continue;
        const prev = existingConnMap.get(conn.id);
        if (!prev) {
          writes.push({ storeName: STORES.AI_CONNECTIONS, record: conn });
        } else if (selection.conflictStrategy === 'skip') {
          continue;
        } else if (selection.conflictStrategy === 'replace' || selection.conflictStrategy === 'merge') {
          const backupHasKey = Boolean(conn.apiKeySecret && conn.apiKeySecret.trim().length > 0);
          const localHasKey = Boolean(prev.apiKeySecret && prev.apiKeySecret.trim().length > 0);
          const preserveLocalKey = !backupHasKey && localHasKey;
          if (preserveLocalKey) report.secretsPreservedLocalCount += 1;
          writes.push({
            storeName: STORES.AI_CONNECTIONS,
            record: {
              ...prev,
              ...conn,
              apiKeySecret: backupHasKey ? conn.apiKeySecret : prev.apiKeySecret,
              hasApiKeyConfigured: backupHasKey || localHasKey,
            },
          });
        }
      }
    }

    if (pkg.aiFeatureRouting && selection.conflictStrategy === 'replace') {
      writes.push({
        storeName: STORES.META,
        record: { key: 'ai_feature_routing', value: pkg.aiFeatureRouting },
      });
    }
    if (pkg.appearance && selection.conflictStrategy === 'replace') {
      writes.push({
        storeName: STORES.META,
        record: { key: 'appearance_mode', value: pkg.appearance },
      });
    }
    if (pkg.appLanguage && selection.conflictStrategy === 'replace') {
      writes.push({
        storeName: STORES.META,
        record: { key: 'app_language', value: pkg.appLanguage },
      });
    }
    if (pkg.previewMediaMode && selection.conflictStrategy === 'replace') {
      writes.push({
        storeName: STORES.META,
        record: { key: 'preview_media_mode', value: pkg.previewMediaMode },
      });
    }
    if (pkg.versionHistoryConfig && selection.conflictStrategy === 'replace') {
      writes.push({
        storeName: STORES.META,
        record: { key: 'version_history_config', value: pkg.versionHistoryConfig },
      });
    }
    if (pkg.legalNoticeState && selection.conflictStrategy === 'replace') {
      writes.push({
        storeName: STORES.META,
        record: { key: 'legal_notice_state', value: pkg.legalNoticeState },
      });
    }
    if (pkg.syncServiceConfig && selection.conflictStrategy !== 'skip') {
      const backupHasToken = Boolean(
        pkg.syncServiceConfig.authTokenSecret &&
          pkg.syncServiceConfig.authTokenSecret.trim().length > 0
      );
      const localHasToken = Boolean(
        existingSyncConfig?.authTokenSecret &&
          existingSyncConfig.authTokenSecret.trim().length > 0
      );
      if (!backupHasToken && localHasToken) report.secretsPreservedLocalCount += 1;
      if (!existingSyncConfig || selection.conflictStrategy === 'replace') {
        writes.push({
          storeName: STORES.META,
          record: {
            key: 'sync_service_config',
            value: {
              ...(existingSyncConfig ?? {}),
              ...pkg.syncServiceConfig,
              authTokenSecret: backupHasToken
                ? pkg.syncServiceConfig.authTokenSecret
                : existingSyncConfig?.authTokenSecret,
              hasAuthTokenConfigured: backupHasToken || localHasToken,
            },
          },
        });
      }
    }
    if (pkg.syncConflicts && selection.conflictStrategy === 'replace') {
      writes.push({
        storeName: STORES.META,
        record: { key: 'sync_conflicts', value: pkg.syncConflicts },
      });
    }
    // Intentionally NOT writing STORES.META['workspace_mode'] here!
  }

  // Commit ALL writes in ONE atomic multi-store transaction (rolls back completely on failure)
  await adapter.applyBatchAtomic(writes);

  return report;
}
