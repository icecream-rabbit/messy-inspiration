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
  MessageAnnotation,
  MessySpaceDoc,
  PersonalTemplateDoc,
  SerializedBlobPayload,
  SerializedCreativeCanvasDoc,
  SourceReferenceRecord,
  WorkspaceExportBundle,
  WorkspaceMode,
} from '../types/models';
import {
  initializeWorkspaceStorage,
  saveAiConnectionProfile,
  saveAiFeatureRouting,
  saveAiSummary,
  saveAppearanceMode,
  saveArchiveFolders,
  saveArchiveProjects,
  saveArchiveRecord,
  saveArchiveTags,
  saveCanvasItem,
  saveChatFolders,
  saveChatTags,
  saveChatThread,
  saveCreativeCanvas,
  saveCreativePreview,
  saveCreativeVersionSnapshot,
  saveJournalEntry,
  saveMessageAnnotation,
  saveMessySpace,
  savePersonalTemplate,
  saveSourceReference,
  saveWorkspaceModePreference,
} from './db';
import { getTranslations } from '../i18n/I18nContext';
import { getIntlLocale } from '../utils/formatters';
import {
  resolveReadableArchiveTranscript,
  unescapeLiteralNewlines,
} from '../utils/conversationFormatter';
import { resolveAndAssignArchiveProjects } from './archiveProjectResolver';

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
  selectedJournalIds?: string[];
  language?: AppLanguage;
}

export async function exportWorkspaceData(options: ExportOptions): Promise<{
  blob: Blob;
  filename: string;
}> {
  const lang: AppLanguage = options.language ?? 'zh-TW';
  const data = await initializeWorkspaceStorage();
  const includeCanvas = options.categories.includes('canvas');
  const includeCreativeCanvas = options.categories.includes('creative_canvas');
  const includeChat = options.categories.includes('chat');
  const includeArchive = options.categories.includes('archive');
  const includePreview = options.categories.includes('preview');
  const includePersonalTemplates = options.categories.includes('personal_templates');
  const includeVersions = options.categories.includes('versions');
  const includeReferences = options.categories.includes('references');
  const includeJournal = options.categories.includes('journal');
  const includeSettings = options.categories.includes('settings');

  const isSelective = options.scope === 'single' || options.scope === 'selected';

  const filteredCreativeCanvases = !includeCreativeCanvas
    ? []
    : isSelective
      ? data.creativeCanvases.filter((cc) =>
          options.selectedCreativeCanvasIds?.includes(cc.id)
        )
      : data.creativeCanvases;

  const filteredCanvas = !includeCanvas
    ? []
    : isSelective
      ? data.canvasItems.filter((c) => options.selectedCanvasIds?.includes(c.id))
      : data.canvasItems;

  const filteredSpaces = !includeCanvas
    ? []
    : isSelective
      ? options.selectedSpaceIds && options.selectedSpaceIds.length > 0
        ? data.messySpaces.filter((sp) => options.selectedSpaceIds!.includes(sp.id))
        : data.messySpaces.filter((sp) =>
            filteredCanvas.some((item) => item.spaceId === sp.id)
          )
      : data.messySpaces;

  const filteredPreviews = !includePreview
    ? []
    : isSelective && options.selectedPreviewIds && options.selectedPreviewIds.length > 0
      ? data.creativePreviews.filter((pv) =>
          options.selectedPreviewIds!.includes(pv.id)
        )
      : data.creativePreviews;

  const filteredPersonalTemplates = !includePersonalTemplates
    ? []
    : isSelective &&
        options.selectedPersonalTemplateIds &&
        options.selectedPersonalTemplateIds.length > 0
      ? data.personalTemplates.filter((tp) =>
          options.selectedPersonalTemplateIds!.includes(tp.id)
        )
      : data.personalTemplates;

  const filteredThreads = !includeChat
    ? []
    : isSelective
      ? data.chatThreads.filter((t) => options.selectedThreadIds?.includes(t.id))
      : data.chatThreads;

  const filteredArchive = !includeArchive
    ? []
    : isSelective
      ? data.archiveRecords.filter((a) => options.selectedArchiveIds?.includes(a.id))
      : data.archiveRecords;

  const filteredVersions = !includeVersions
    ? []
    : isSelective
      ? data.creativeVersions.filter((v) => options.selectedVersionIds?.includes(v.id))
      : data.creativeVersions;

  const filteredReferences = !includeReferences
    ? []
    : isSelective
      ? data.sourceReferences.filter((r) => options.selectedReferenceIds?.includes(r.id))
      : data.sourceReferences;

  const filteredJournal = !includeJournal
    ? []
    : isSelective
      ? data.journalEntries.filter((j) => options.selectedJournalIds?.includes(j.id))
      : data.journalEntries;

  const filteredThreadIdSet = new Set(filteredThreads.map((th) => th.id));
  const filteredArchiveIdSet = new Set(filteredArchive.map((ar) => ar.id));
  const filteredAnnotations = data.messageAnnotations.filter(
    (ann) =>
      (ann.targetKind === 'chat_message' && filteredThreadIdSet.has(ann.containerId)) ||
      (ann.targetKind === 'archive_message' && filteredArchiveIdSet.has(ann.containerId))
  );

  const dateStamp = new Date().toISOString().slice(0, 10);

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
      filteredSpaces.forEach((sp) => {
        sections.push(`- ${sp.title} (${sp.id})`);
      });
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
          const speaker =
            m.role === 'user' ? t.chat.senderUser : t.chat.headerTitle;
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

    if (filteredCreativeCanvases.length > 0) {
      sections.push(`\n\n[${t.creativeCanvas.title}]`);
      filteredCreativeCanvases.forEach((cc) => {
        sections.push(`\n## ${cc.title} (${cc.elements.length} items, ${cc.strokes.length} strokes)`);
        cc.elements.forEach((el) => {
          const textBody = el.text || el.title || el.fileName || '';
          if (textBody) {
            sections.push(`- (${el.kind}) ${textBody}`);
          }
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
        pv.fragments.forEach((fr) => {
          sections.push(`- ${fr.name}: ${fr.summary}`);
        });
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
        if (v.changeDescription) {
          sections.push(v.changeDescription);
        }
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
    };
  }

  if (options.format === 'zip') {
    const zip = new JSZip();
    const assetsFolder = zip.folder('assets');

    const serializedCanvas = filteredCanvas.map(({ blob, ...rest }) => {
      let blobAssetKey: string | undefined;
      if (blob && assetsFolder) {
        const safeName = (rest.fileName || `${rest.id}.bin`).replace(/[^\w.-]/g, '_');
        blobAssetKey = `assets/${rest.id}_${safeName}`;
        assetsFolder.file(`${rest.id}_${safeName}`, blob);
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
      }
      return {
        ...rest,
        hasBinaryBlob: Boolean(imageBlob),
        blobAssetKey,
      };
    });

    const bundle: WorkspaceExportBundle = {
      exportVersion: 5,
      exportedAt: new Date().toISOString(),
      appName: 'Messy Inspiration',
      scope: options.scope,
      categories: options.categories,
      messySpaces: includeCanvas ? filteredSpaces : undefined,
      canvasItems: serializedCanvas,
      creativeCanvases: serializedCreativeCanvases,
      chatThreads: serializedThreads,
      chatFolders: includeChat ? data.chatFolders : undefined,
      chatTags: includeChat ? data.chatTags : undefined,
      archiveRecords: filteredArchive,
      archiveProjects: includeArchive ? data.archiveProjects : undefined,
      archiveFolders: includeArchive ? data.archiveFolders : undefined,
      archiveTags: includeArchive ? data.archiveTags : undefined,
      creativePreviews: includePreview ? filteredPreviews : undefined,
      creativePreview: includePreview ? filteredPreviews[0] : undefined,
      personalTemplates: includePersonalTemplates ? filteredPersonalTemplates : undefined,
      aiSummaries: includePreview && includeChat ? data.aiSummaries : undefined,
      creativeVersions: includeVersions ? filteredVersions : undefined,
      sourceReferences: includeReferences ? serializedReferences : undefined,
      journalEntries: includeJournal ? filteredJournal : undefined,
      messageAnnotations:
        includeChat || includeArchive ? filteredAnnotations : undefined,
      aiConnections:
        includeSettings && (includeChat || includeArchive)
          ? data.aiConnections.map(({ apiKeySecret: _secret, ...safe }) => safe)
          : undefined,
      aiFeatureRouting:
        includeSettings && (includeChat || includeArchive)
          ? data.aiFeatureRouting
          : undefined,
      appearance: includeSettings ? data.appearance : undefined,
      workspaceMode: includeSettings ? data.workspaceMode : undefined,
    };

    zip.file('backup.json', JSON.stringify(bundle, null, 2));
    const zipBlob = await zip.generateAsync({ type: 'blob' });
    return {
      blob: zipBlob,
      filename: `messy-inspiration-backup-${dateStamp}.zip`,
    };
  }

  // Default: JSON with embedded base64 blobs for complete single-file portability
  const blobsMap: Record<string, SerializedBlobPayload> = {};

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
      }
      return {
        ...rest,
        hasBinaryBlob: Boolean(imageBlob),
        blobAssetKey,
      };
    })
  );

  const bundle: WorkspaceExportBundle = {
    exportVersion: 5,
    exportedAt: new Date().toISOString(),
    appName: 'Messy Inspiration',
    scope: options.scope,
    categories: options.categories,
    messySpaces: includeCanvas ? filteredSpaces : undefined,
    canvasItems: serializedCanvas,
    creativeCanvases: serializedCreativeCanvases,
    chatThreads: serializedThreads,
    chatFolders: includeChat ? data.chatFolders : undefined,
    chatTags: includeChat ? data.chatTags : undefined,
    archiveRecords: filteredArchive,
    archiveProjects: includeArchive ? data.archiveProjects : undefined,
    archiveFolders: includeArchive ? data.archiveFolders : undefined,
    archiveTags: includeArchive ? data.archiveTags : undefined,
    creativePreviews: includePreview ? filteredPreviews : undefined,
    creativePreview: includePreview ? filteredPreviews[0] : undefined,
    personalTemplates: includePersonalTemplates ? filteredPersonalTemplates : undefined,
    aiSummaries: includePreview && includeChat ? data.aiSummaries : undefined,
    creativeVersions: includeVersions ? filteredVersions : undefined,
    sourceReferences: includeReferences ? serializedReferences : undefined,
    journalEntries: includeJournal ? filteredJournal : undefined,
    messageAnnotations:
      includeChat || includeArchive ? filteredAnnotations : undefined,
    aiConnections:
      includeSettings && (includeChat || includeArchive)
        ? data.aiConnections.map(({ apiKeySecret: _secret, ...safe }) => safe)
        : undefined,
    aiFeatureRouting:
      includeSettings && (includeChat || includeArchive)
        ? data.aiFeatureRouting
        : undefined,
    appearance: includeSettings ? data.appearance : undefined,
    workspaceMode: includeSettings ? data.workspaceMode : undefined,
    blobs: blobsMap,
  };

  return {
    blob: new Blob([JSON.stringify(bundle, null, 2)], {
      type: 'application/json;charset=utf-8',
    }),
    filename: `messy-inspiration-${dateStamp}.json`,
  };
}

export interface ParsedBackupPackage {
  format: 'json' | 'txt' | 'zip';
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
  journalEntries?: CreativeJournalEntry[];
  messageAnnotations?: MessageAnnotation[];
  aiConnections?: AiConnectionProfile[];
  aiFeatureRouting?: AiFeatureRouting[];
  appearance?: AppearanceMode;
  workspaceMode?: WorkspaceMode;
}

export async function parseBackupImportFile(
  file: File,
  language: AppLanguage = 'zh-TW'
): Promise<ParsedBackupPackage> {
  const lower = file.name.toLowerCase();

  const svc = getTranslations(language).services;

  if (lower.endsWith('.zip')) {
    const zip = await JSZip.loadAsync(file);
    const jsonFile = zip.file('backup.json');
    if (!jsonFile) {
      throw new Error(svc.zipMissingBackupJson);
    }
    const rawJson = await jsonFile.async('string');
    const parsed = JSON.parse(rawJson) as WorkspaceExportBundle;
    if (parsed.appName !== 'Messy Inspiration') {
      throw new Error(svc.invalidBackupIdentifier);
    }

    const canvasItems: CanvasItem[] = await Promise.all(
      (parsed.canvasItems ?? []).map(async (item) => {
        let blob: Blob | undefined;
        if (item.blobAssetKey) {
          const entry = zip.file(item.blobAssetKey);
          if (entry) {
            const ab = await entry.async('arraybuffer');
            blob = new Blob([ab], {
              type: item.mimeType || 'application/octet-stream',
            });
          }
        }
        const { hasBinaryBlob: _h, blobAssetKey: _k, ...rest } = item;
        return { ...rest, blob };
      })
    );

    const chatThreads: ChatThread[] = await Promise.all(
      (parsed.chatThreads ?? []).map(async (thread) => ({
        ...thread,
        messages: await Promise.all(
          thread.messages.map(async (msg) => ({
            ...msg,
            attachments: msg.attachments
              ? await Promise.all(
                  msg.attachments.map(async (att) => {
                    let blob: Blob | undefined;
                    if (att.blobAssetKey) {
                      const entry = zip.file(att.blobAssetKey);
                      if (entry) {
                        const ab = await entry.async('arraybuffer');
                        blob = new Blob([ab], {
                          type: att.mimeType || 'application/octet-stream',
                        });
                      }
                    }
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
      (parsed.creativeCanvases ?? []).map(async (cc) => ({
        ...cc,
        elements: await Promise.all(
          cc.elements.map(async (el) => {
            let blob: Blob | undefined;
            if (el.blobAssetKey) {
              const entry = zip.file(el.blobAssetKey);
              if (entry) {
                const ab = await entry.async('arraybuffer');
                blob = new Blob([ab], {
                  type: el.mimeType || 'application/octet-stream',
                });
              }
            }
            const { hasBinaryBlob: _h, blobAssetKey: _k, ...rest } = el;
            return { ...rest, blob };
          })
        ),
      }))
    );

    const sourceReferences: SourceReferenceRecord[] = await Promise.all(
      (parsed.sourceReferences ?? []).map(async (ref) => {
        let imageBlob: Blob | undefined;
        if (ref.blobAssetKey) {
          const entry = zip.file(ref.blobAssetKey);
          if (entry) {
            const ab = await entry.async('arraybuffer');
            imageBlob = new Blob([ab], {
              type: ref.imageMimeType || 'application/octet-stream',
            });
          }
        }
        const { hasBinaryBlob: _h, blobAssetKey: _k, ...rest } = ref;
        return { ...rest, imageBlob };
      })
    );

    const creativePreviews: CreativePreviewData[] | undefined =
      Array.isArray(parsed.creativePreviews) && parsed.creativePreviews.length > 0
        ? parsed.creativePreviews
        : parsed.creativePreview
          ? [parsed.creativePreview]
          : undefined;

    return {
      format: 'zip',
      messySpaces: parsed.messySpaces,
      canvasItems,
      creativeCanvases,
      chatThreads,
      chatFolders: parsed.chatFolders,
      chatTags: parsed.chatTags,
      archiveRecords: parsed.archiveRecords ?? [],
      archiveProjects: parsed.archiveProjects,
      archiveFolders: parsed.archiveFolders,
      archiveTags: parsed.archiveTags,
      creativePreviews,
      creativePreview: parsed.creativePreview ?? creativePreviews?.[0],
      personalTemplates: parsed.personalTemplates,
      aiSummaries: parsed.aiSummaries,
      creativeVersions: parsed.creativeVersions,
      sourceReferences,
      journalEntries: parsed.journalEntries,
      messageAnnotations: parsed.messageAnnotations,
      aiConnections: parsed.aiConnections as AiConnectionProfile[] | undefined,
      aiFeatureRouting: parsed.aiFeatureRouting,
      appearance: parsed.appearance,
      workspaceMode: parsed.workspaceMode,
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
    return {
      format: 'txt',
      canvasItems: [note],
      chatThreads: [],
      archiveRecords: [],
    };
  }

  // JSON format
  const raw = await file.text();
  let parsed: WorkspaceExportBundle;
  try {
    parsed = JSON.parse(raw) as WorkspaceExportBundle;
  } catch {
    throw new Error(svc.invalidJsonFile);
  }

  if (!parsed || parsed.appName !== 'Messy Inspiration') {
    throw new Error(svc.invalidBackupIdentifier);
  }

  const blobsMap = parsed.blobs ?? {};

  const canvasItems: CanvasItem[] = (parsed.canvasItems ?? []).map((item) => {
    let blob: Blob | undefined;
    if (item.blobAssetKey && blobsMap[item.blobAssetKey]) {
      const payload = blobsMap[item.blobAssetKey];
      blob = base64ToBlob(payload.base64, payload.mimeType);
    }
    const { hasBinaryBlob: _h, blobAssetKey: _k, ...rest } = item;
    return { ...rest, blob };
  });

  const chatThreads: ChatThread[] = (parsed.chatThreads ?? []).map((thread) => ({
    ...thread,
    messages: thread.messages.map((msg) => ({
      ...msg,
      attachments: msg.attachments?.map((att) => {
        let blob: Blob | undefined;
        if (att.blobAssetKey && blobsMap[att.blobAssetKey]) {
          const payload = blobsMap[att.blobAssetKey];
          blob = base64ToBlob(payload.base64, payload.mimeType);
        }
        const { hasBinaryBlob: _h, blobAssetKey: _k, ...rest } = att;
        return { ...rest, blob };
      }),
    })),
  }));

  const creativeCanvases: CreativeCanvasDoc[] = (
    parsed.creativeCanvases ?? []
  ).map((cc) => ({
    ...cc,
    elements: cc.elements.map((el) => {
      let blob: Blob | undefined;
      if (el.blobAssetKey && blobsMap[el.blobAssetKey]) {
        const payload = blobsMap[el.blobAssetKey];
        blob = base64ToBlob(payload.base64, payload.mimeType);
      }
      const { hasBinaryBlob: _h, blobAssetKey: _k, ...rest } = el;
      return { ...rest, blob };
    }),
  }));

  const sourceReferences: SourceReferenceRecord[] = (
    parsed.sourceReferences ?? []
  ).map((ref) => {
    let imageBlob: Blob | undefined;
    if (ref.blobAssetKey && blobsMap[ref.blobAssetKey]) {
      const payload = blobsMap[ref.blobAssetKey];
      imageBlob = base64ToBlob(payload.base64, payload.mimeType);
    }
    const { hasBinaryBlob: _h, blobAssetKey: _k, ...rest } = ref;
    return { ...rest, imageBlob };
  });

  const creativePreviews: CreativePreviewData[] | undefined =
    Array.isArray(parsed.creativePreviews) && parsed.creativePreviews.length > 0
      ? parsed.creativePreviews
      : parsed.creativePreview
        ? [parsed.creativePreview]
        : undefined;

  return {
    format: 'json',
    messySpaces: parsed.messySpaces,
    canvasItems,
    creativeCanvases,
    chatThreads,
    chatFolders: parsed.chatFolders,
    chatTags: parsed.chatTags,
    archiveRecords: parsed.archiveRecords ?? [],
    archiveProjects: parsed.archiveProjects,
    archiveFolders: parsed.archiveFolders,
    archiveTags: parsed.archiveTags,
    creativePreviews,
    creativePreview: parsed.creativePreview ?? creativePreviews?.[0],
    personalTemplates: parsed.personalTemplates,
    aiSummaries: parsed.aiSummaries,
    creativeVersions: parsed.creativeVersions,
    sourceReferences,
    journalEntries: parsed.journalEntries,
    messageAnnotations: parsed.messageAnnotations,
    aiConnections: parsed.aiConnections as AiConnectionProfile[] | undefined,
    aiFeatureRouting: parsed.aiFeatureRouting,
    appearance: parsed.appearance,
    workspaceMode: parsed.workspaceMode,
  };
}

export interface ApplyImportSelection {
  selectedSpaceIds?: string[];
  selectedCanvasIds: string[];
  selectedThreadIds: string[];
  selectedArchiveIds: string[];
  selectedPreviewIds?: string[];
  selectedPersonalTemplateIds?: string[];
  selectedVersionIds?: string[];
  selectedReferenceIds?: string[];
  selectedJournalIds?: string[];
  includePreview: boolean;
  includeSettings: boolean;
  conflictStrategy: ImportConflictStrategy;
}

export interface ImportSummaryReport {
  added: number;
  updated: number;
  skipped: number;
}

export async function applyBackupImportPackage(
  pkg: ParsedBackupPackage,
  selection: ApplyImportSelection
): Promise<ImportSummaryReport> {
  const existing = await initializeWorkspaceStorage();
  const report: ImportSummaryReport = { added: 0, updated: 0, skipped: 0 };

  const existingSpaceMap = new Map(existing.messySpaces.map((s) => [s.id, s]));
  const existingCanvasMap = new Map(existing.canvasItems.map((i) => [i.id, i]));
  const existingThreadMap = new Map(existing.chatThreads.map((t) => [t.id, t]));
  const existingArchiveMap = new Map(existing.archiveRecords.map((a) => [a.id, a]));

  // 0. Messy Spaces
  if (pkg.messySpaces?.length) {
    const allowedSpaceIds = selection.selectedSpaceIds
      ? new Set(selection.selectedSpaceIds)
      : null;
    for (const sp of pkg.messySpaces) {
      if (allowedSpaceIds && !allowedSpaceIds.has(sp.id)) continue;
      const prev = existingSpaceMap.get(sp.id);
      if (!prev) {
        await saveMessySpace(sp);
        report.added++;
      } else if (selection.conflictStrategy === 'skip') {
        report.skipped++;
      } else if (selection.conflictStrategy === 'replace') {
        await saveMessySpace(sp);
        report.updated++;
      } else if (sp.updatedAt > prev.updatedAt) {
        await saveMessySpace({ ...prev, ...sp });
        report.updated++;
      } else {
        report.skipped++;
      }
    }
  }

  // 1. Canvas Items
  for (const item of pkg.canvasItems) {
    if (!selection.selectedCanvasIds.includes(item.id)) continue;
    const prev = existingCanvasMap.get(item.id);
    if (!prev) {
      await saveCanvasItem(item);
      report.added++;
    } else if (selection.conflictStrategy === 'skip') {
      report.skipped++;
    } else if (selection.conflictStrategy === 'replace') {
      await saveCanvasItem(item);
      report.updated++;
    } else {
      await saveCanvasItem({
        ...prev,
        ...item,
        blob: item.blob ?? prev.blob,
        updatedAt: Math.max(prev.updatedAt, item.updatedAt),
      });
      report.updated++;
    }
  }

  // 1b. Creative Canvases
  if (pkg.creativeCanvases?.length) {
    const existingCreativeMap = new Map(
      existing.creativeCanvases.map((cc) => [cc.id, cc])
    );
    for (const cc of pkg.creativeCanvases) {
      const prev = existingCreativeMap.get(cc.id);
      if (!prev) {
        await saveCreativeCanvas(cc);
        report.added++;
      } else if (selection.conflictStrategy === 'skip') {
        report.skipped++;
      } else if (selection.conflictStrategy === 'replace') {
        await saveCreativeCanvas(cc);
        report.updated++;
      } else if (cc.updatedAt > prev.updatedAt) {
        const prevBlobs = new Map(
          prev.elements.filter((el) => el.blob).map((el) => [el.id, el.blob])
        );
        await saveCreativeCanvas({
          ...cc,
          elements: cc.elements.map((el) => ({
            ...el,
            blob: el.blob ?? prevBlobs.get(el.id),
          })),
        });
        report.updated++;
      } else {
        report.skipped++;
      }
    }
  }

  // 2. Chat with Buddies Threads
  for (const thread of pkg.chatThreads) {
    if (!selection.selectedThreadIds.includes(thread.id)) continue;
    const prev = existingThreadMap.get(thread.id);
    if (!prev) {
      await saveChatThread(thread);
      report.added++;
    } else if (selection.conflictStrategy === 'skip') {
      report.skipped++;
    } else if (selection.conflictStrategy === 'replace') {
      await saveChatThread(thread);
      report.updated++;
    } else {
      const seenMsgIds = new Set(prev.messages.map((m) => m.id));
      const mergedMessages = [
        ...prev.messages,
        ...thread.messages.filter((m) => !seenMsgIds.has(m.id)),
      ].sort((a, b) => a.createdAt - b.createdAt);
      await saveChatThread({
        ...prev,
        messages: mergedMessages,
        updatedAt: Math.max(prev.updatedAt, thread.updatedAt),
      });
      report.updated++;
    }
  }

  // 2b. Buddy Chat Folders & Tags (independent of External Archive)
  if (selection.selectedThreadIds.length > 0 && pkg.chatFolders?.length) {
    const existingIds = new Set(existing.chatFolders.map((f) => f.id));
    const merged = [
      ...existing.chatFolders,
      ...pkg.chatFolders.filter((f) => !existingIds.has(f.id)),
    ];
    await saveChatFolders(merged);
  }
  if (selection.selectedThreadIds.length > 0 && pkg.chatTags?.length) {
    const existingIds = new Set(existing.chatTags.map((tg) => tg.id));
    const merged = [
      ...existing.chatTags,
      ...pkg.chatTags.filter((tg) => !existingIds.has(tg.id)),
    ];
    await saveChatTags(merged);
  }

  // 3a. Merge Archive Projects first (deduplicating by id OR matching sourcePlatform + sourceProjectId)
  const mergedArchiveProjects = [...existing.archiveProjects];
  const remappedProjectIds = new Map<string, string>();
  if (selection.selectedArchiveIds.length > 0 && pkg.archiveProjects?.length) {
    const existingIds = new Set(mergedArchiveProjects.map((p) => p.id));
    for (const incomingProj of pkg.archiveProjects) {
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
    }
    await saveArchiveProjects(mergedArchiveProjects);
  }

  // 3b. External AI Archive Records (resolving project assignments idempotently)
  const selectedIncomingArchive = pkg.archiveRecords
    .filter((rec) => selection.selectedArchiveIds.includes(rec.id))
    .map((rec) =>
      rec.projectId && remappedProjectIds.has(rec.projectId)
        ? { ...rec, projectId: remappedProjectIds.get(rec.projectId)! }
        : rec
    );
  const archiveResolution = resolveAndAssignArchiveProjects({
    records: selectedIncomingArchive,
    existingProjects: mergedArchiveProjects,
    language: existing.appLanguage,
    assignmentMode: 'migrated',
  });
  if (archiveResolution.projectsChanged) {
    await saveArchiveProjects(archiveResolution.projects);
  }

  for (const rec of archiveResolution.records) {
    const prev = existingArchiveMap.get(rec.id);
    if (!prev) {
      await saveArchiveRecord(rec);
      report.added++;
    } else if (selection.conflictStrategy === 'skip') {
      report.skipped++;
    } else if (selection.conflictStrategy === 'replace') {
      await saveArchiveRecord(rec);
      report.updated++;
    } else {
      await saveArchiveRecord({
        ...prev,
        ...rec,
        rawMessages: prev.rawMessages.length > 0 ? prev.rawMessages : rec.rawMessages,
        userNotes: prev.userNotes || rec.userNotes,
        buddyAccess: prev.buddyAccess ?? rec.buddyAccess,
      });
      report.updated++;
    }
  }

  if (selection.selectedArchiveIds.length > 0 && pkg.archiveFolders?.length) {
    const existingIds = new Set(existing.archiveFolders.map((f) => f.id));
    const merged = [
      ...existing.archiveFolders,
      ...pkg.archiveFolders
        .filter((f) => !existingIds.has(f.id))
        .map((f) =>
          f.projectId && remappedProjectIds.has(f.projectId)
            ? { ...f, projectId: remappedProjectIds.get(f.projectId)! }
            : f
        ),
    ];
    await saveArchiveFolders(merged);
  }
  if (selection.selectedArchiveIds.length > 0 && pkg.archiveTags?.length) {
    const existingIds = new Set(existing.archiveTags.map((tg) => tg.id));
    const merged = [
      ...existing.archiveTags,
      ...pkg.archiveTags.filter((tg) => !existingIds.has(tg.id)),
    ];
    await saveArchiveTags(merged);
  }

  // 4. Creative Previews (multi-preview with v1-v4 fallback) & Mode 2 AI Summaries
  const previewsToImport =
    pkg.creativePreviews && pkg.creativePreviews.length > 0
      ? pkg.creativePreviews
      : pkg.creativePreview
        ? [pkg.creativePreview]
        : [];
  if (selection.includePreview && previewsToImport.length > 0) {
    const existingPreviewMap = new Map(
      existing.creativePreviews.map((pv) => [pv.id, pv])
    );
    const allowedPreviewIds = selection.selectedPreviewIds
      ? new Set(selection.selectedPreviewIds)
      : null;

    for (const incomingPreview of previewsToImport) {
      if (allowedPreviewIds && !allowedPreviewIds.has(incomingPreview.id)) continue;
      const prev = existingPreviewMap.get(incomingPreview.id);
      if (!prev) {
        await saveCreativePreview(incomingPreview);
        report.added++;
      } else if (selection.conflictStrategy === 'skip') {
        report.skipped++;
      } else if (selection.conflictStrategy === 'replace') {
        await saveCreativePreview(incomingPreview);
        report.updated++;
      } else {
        await saveCreativePreview({
          ...prev,
          conceptTitle: prev.conceptTitle || incomingPreview.conceptTitle,
          conceptSummary: prev.conceptSummary || incomingPreview.conceptSummary,
          fragments:
            prev.fragments.length >= incomingPreview.fragments.length
              ? prev.fragments
              : incomingPreview.fragments,
          customSections:
            (prev.customSections?.length ?? 0) >= (incomingPreview.customSections?.length ?? 0)
              ? prev.customSections
              : incomingPreview.customSections,
          updatedAt: Math.max(prev.updatedAt, incomingPreview.updatedAt),
        });
        report.updated++;
      }
    }
  }

  if (selection.includePreview && pkg.aiSummaries?.length) {
    const existingSummaryMap = new Map(existing.aiSummaries.map((s) => [s.id, s]));
    for (const summary of pkg.aiSummaries) {
      const prev = existingSummaryMap.get(summary.id);
      if (!prev) {
        await saveAiSummary(summary);
        report.added++;
      } else if (selection.conflictStrategy === 'skip') {
        report.skipped++;
      } else if (selection.conflictStrategy === 'replace') {
        await saveAiSummary(summary);
        report.updated++;
      } else if (!prev.isUserEdited && summary.updatedAt > prev.updatedAt) {
        await saveAiSummary(summary);
        report.updated++;
      } else {
        report.skipped++;
      }
    }
  }

  // 4b. Creative Version Snapshots
  if (pkg.creativeVersions?.length) {
    const existingVersionMap = new Map(
      existing.creativeVersions.map((v) => [v.id, v])
    );
    const allowedIds = selection.selectedVersionIds
      ? new Set(selection.selectedVersionIds)
      : null;
    for (const version of pkg.creativeVersions) {
      if (allowedIds && !allowedIds.has(version.id)) continue;
      const prev = existingVersionMap.get(version.id);
      if (!prev) {
        await saveCreativeVersionSnapshot(version);
        report.added++;
      } else if (selection.conflictStrategy === 'skip') {
        report.skipped++;
      } else if (selection.conflictStrategy === 'replace') {
        await saveCreativeVersionSnapshot(version);
        report.updated++;
      } else {
        report.skipped++;
      }
    }
  }

  // 4c. Source & Reference Tracker Records
  if (pkg.sourceReferences?.length) {
    const existingRefMap = new Map(
      existing.sourceReferences.map((r) => [r.id, r])
    );
    const allowedIds = selection.selectedReferenceIds
      ? new Set(selection.selectedReferenceIds)
      : null;
    for (const ref of pkg.sourceReferences) {
      if (allowedIds && !allowedIds.has(ref.id)) continue;
      const prev = existingRefMap.get(ref.id);
      if (!prev) {
        await saveSourceReference(ref);
        report.added++;
      } else if (selection.conflictStrategy === 'skip') {
        report.skipped++;
      } else if (selection.conflictStrategy === 'replace') {
        await saveSourceReference(ref);
        report.updated++;
      } else {
        await saveSourceReference({
          ...prev,
          ...ref,
          imageBlob: ref.imageBlob ?? prev.imageBlob,
          notes: prev.notes || ref.notes,
          updatedAt: Math.max(prev.updatedAt, ref.updatedAt),
        });
        report.updated++;
      }
    }
  }

  // 4d. Manual Creative Process Journal Entries
  if (pkg.journalEntries?.length) {
    const existingJournalMap = new Map(
      existing.journalEntries.map((j) => [j.id, j])
    );
    const allowedIds = selection.selectedJournalIds
      ? new Set(selection.selectedJournalIds)
      : null;
    for (const entry of pkg.journalEntries) {
      if (allowedIds && !allowedIds.has(entry.id)) continue;
      const prev = existingJournalMap.get(entry.id);
      if (!prev) {
        await saveJournalEntry(entry);
        report.added++;
      } else if (selection.conflictStrategy === 'skip') {
        report.skipped++;
      } else if (selection.conflictStrategy === 'replace') {
        await saveJournalEntry(entry);
        report.updated++;
      } else if (entry.updatedAt > prev.updatedAt) {
        await saveJournalEntry(entry);
        report.updated++;
      } else {
        report.skipped++;
      }
    }
  }

  // 4e. Private Personal Templates
  if (pkg.personalTemplates?.length) {
    const existingTplMap = new Map(
      existing.personalTemplates.map((tp) => [tp.id, tp])
    );
    const allowedTplIds = selection.selectedPersonalTemplateIds
      ? new Set(selection.selectedPersonalTemplateIds)
      : null;
    for (const tpl of pkg.personalTemplates) {
      if (allowedTplIds && !allowedTplIds.has(tpl.id)) continue;
      const prev = existingTplMap.get(tpl.id);
      if (!prev) {
        await savePersonalTemplate({ ...tpl, isPrivateLocal: true });
        report.added++;
      } else if (selection.conflictStrategy === 'skip') {
        report.skipped++;
      } else if (selection.conflictStrategy === 'replace' || tpl.updatedAt > prev.updatedAt) {
        await savePersonalTemplate({ ...tpl, isPrivateLocal: true });
        report.updated++;
      } else {
        report.skipped++;
      }
    }
  }

  // 4f. Message Annotations
  if (pkg.messageAnnotations?.length) {
    const existingAnnMap = new Map(
      existing.messageAnnotations.map((a) => [a.id, a])
    );
    const allowedThreadIds = new Set(selection.selectedThreadIds);
    const allowedArchiveIds = new Set(selection.selectedArchiveIds);
    for (const ann of pkg.messageAnnotations) {
      const containerAllowed =
        (ann.targetKind === 'chat_message' && allowedThreadIds.has(ann.containerId)) ||
        (ann.targetKind === 'archive_message' && allowedArchiveIds.has(ann.containerId));
      if (!containerAllowed) continue;
      const prev = existingAnnMap.get(ann.id);
      if (!prev) {
        await saveMessageAnnotation(ann);
        report.added++;
      } else if (selection.conflictStrategy === 'skip') {
        report.skipped++;
      } else if (selection.conflictStrategy === 'replace' || ann.updatedAt > prev.updatedAt) {
        await saveMessageAnnotation(ann);
        report.updated++;
      } else {
        report.skipped++;
      }
    }
  }

  // 5. Settings
  if (selection.includeSettings) {
    if (pkg.aiConnections) {
      for (const conn of pkg.aiConnections) {
        const exists = existing.aiConnections.some((c) => c.id === conn.id);
        if (!exists || selection.conflictStrategy === 'replace') {
          await saveAiConnectionProfile(conn);
        }
      }
    }
    if (pkg.aiFeatureRouting && selection.conflictStrategy === 'replace') {
      await saveAiFeatureRouting(pkg.aiFeatureRouting);
    }
    if (pkg.appearance && selection.conflictStrategy === 'replace') {
      await saveAppearanceMode(pkg.appearance);
    }
    if (pkg.workspaceMode && selection.conflictStrategy === 'replace') {
      await saveWorkspaceModePreference(pkg.workspaceMode);
    }
  }

  return report;
}
