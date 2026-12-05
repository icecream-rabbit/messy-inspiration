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
  CreativePreviewData,
  ExportCategory,
  ExportFormat,
  ExportScope,
  ImportConflictStrategy,
  SerializedBlobPayload,
  SerializedCreativeCanvasDoc,
  WorkspaceExportBundle,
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
} from './db';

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
  selectedCanvasIds?: string[];
  selectedCreativeCanvasIds?: string[];
  selectedThreadIds?: string[];
  selectedArchiveIds?: string[];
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
  const includeSettings = options.categories.includes('settings');

  const filteredCreativeCanvases = !includeCreativeCanvas
    ? []
    : options.scope === 'single' || options.scope === 'selected'
      ? data.creativeCanvases.filter((cc) =>
          options.selectedCreativeCanvasIds?.includes(cc.id)
        )
      : data.creativeCanvases;

  const filteredCanvas = !includeCanvas
    ? []
    : options.scope === 'single' || options.scope === 'selected'
      ? data.canvasItems.filter((c) => options.selectedCanvasIds?.includes(c.id))
      : data.canvasItems;

  const filteredThreads = !includeChat
    ? []
    : options.scope === 'single' || options.scope === 'selected'
      ? data.chatThreads.filter((t) => options.selectedThreadIds?.includes(t.id))
      : data.chatThreads;

  const filteredArchive = !includeArchive
    ? []
    : options.scope === 'single' || options.scope === 'selected'
      ? data.archiveRecords.filter((a) => options.selectedArchiveIds?.includes(a.id))
      : data.archiveRecords;

  const dateStamp = new Date().toISOString().slice(0, 10);

  if (options.format === 'txt') {
    const sections: string[] = [];
    const locale = lang === 'en' ? 'en-US' : 'zh-TW';
    sections.push(
      lang === 'en'
        ? `Messy Inspiration Export (${new Date().toLocaleString(locale)})`
        : `Messy Inspiration 匯出紀錄 (${new Date().toLocaleString(locale)})`
    );
    sections.push('====================================================');

    if (filteredCanvas.length > 0) {
      sections.push(
        lang === 'en' ? '\n[Messy Space Materials]' : '\n[Messy Space 畫布素材]'
      );
      filteredCanvas.forEach((c) => {
        const fallbackName = lang === 'en' ? 'Untitled' : '未命名';
        sections.push(
          `\n- (${c.type}) ${c.title || c.fileName || fallbackName}\n  ${
            c.content || c.textPreview || c.url || ''
          }`
        );
      });
    }

    if (filteredThreads.length > 0) {
      sections.push(
        lang === 'en' ? '\n\n[Chat with buddies]' : '\n\n[Chat with buddies 對話]'
      );
      filteredThreads.forEach((t) => {
        const archivedTag = t.isArchived
          ? lang === 'en'
            ? ' (Archived)'
            : '（已封存）'
          : '';
        sections.push(`\n## ${t.title}${archivedTag}`);
        t.messages.forEach((m) => {
          const speaker =
            m.role === 'user'
              ? lang === 'en'
                ? 'You'
                : '你'
              : lang === 'en'
                ? 'Buddy'
                : '夥伴';
          sections.push(`[${speaker}] ${m.content}`);
        });
      });
    }

    if (filteredArchive.length > 0) {
      sections.push(
        lang === 'en'
          ? '\n\n[AI Conversation Archive (External Imports)]'
          : '\n\n[AI 對話紀錄庫（外部匯入）]'
      );
      filteredArchive.forEach((a) => {
        sections.push(`\n## ${a.title} (${a.sourcePlatform ?? 'other'})`);
        if (a.userNotes) {
          sections.push(
            lang === 'en'
              ? `Personal Notes: ${a.userNotes}`
              : `個人備註：${a.userNotes}`
          );
        }
        a.rawMessages.forEach((m) => {
          sections.push(`[${m.speakerName || m.role}] ${m.content}`);
        });
      });
    }

    if (filteredCreativeCanvases.length > 0) {
      sections.push(
        lang === 'en' ? '\n\n[Creative Canvas]' : '\n\n[Creative Canvas 創意畫布]'
      );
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

    if (includePreview) {
      sections.push('\n\n[Creative Preview]');
      sections.push(
        `${lang === 'en' ? 'Title: ' : '標題：'}${data.creativePreview.conceptTitle}`
      );
      sections.push(
        `${lang === 'en' ? 'Summary: ' : '概念：'}${data.creativePreview.conceptSummary}`
      );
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

    const bundle: WorkspaceExportBundle = {
      exportVersion: 3,
      exportedAt: new Date().toISOString(),
      appName: 'Messy Inspiration',
      scope: options.scope,
      categories: options.categories,
      canvasItems: serializedCanvas,
      creativeCanvases: serializedCreativeCanvases,
      chatThreads: serializedThreads,
      chatFolders: includeChat ? data.chatFolders : undefined,
      chatTags: includeChat ? data.chatTags : undefined,
      archiveRecords: filteredArchive,
      archiveProjects: includeArchive ? data.archiveProjects : undefined,
      archiveFolders: includeArchive ? data.archiveFolders : undefined,
      archiveTags: includeArchive ? data.archiveTags : undefined,
      creativePreview: includePreview ? data.creativePreview : undefined,
      aiSummaries: includePreview ? data.aiSummaries : undefined,
      aiConnections: includeSettings
        ? data.aiConnections.map(({ apiKeySecret: _secret, ...safe }) => safe)
        : undefined,
      aiFeatureRouting: includeSettings ? data.aiFeatureRouting : undefined,
      appearance: includeSettings ? data.appearance : undefined,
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

  const bundle: WorkspaceExportBundle = {
    exportVersion: 3,
    exportedAt: new Date().toISOString(),
    appName: 'Messy Inspiration',
    scope: options.scope,
    categories: options.categories,
    canvasItems: serializedCanvas,
    creativeCanvases: serializedCreativeCanvases,
    chatThreads: serializedThreads,
    chatFolders: includeChat ? data.chatFolders : undefined,
    chatTags: includeChat ? data.chatTags : undefined,
    archiveRecords: filteredArchive,
    archiveProjects: includeArchive ? data.archiveProjects : undefined,
    archiveFolders: includeArchive ? data.archiveFolders : undefined,
    archiveTags: includeArchive ? data.archiveTags : undefined,
    creativePreview: includePreview ? data.creativePreview : undefined,
    aiSummaries: includePreview ? data.aiSummaries : undefined,
    aiConnections: includeSettings
      ? data.aiConnections.map(({ apiKeySecret: _secret, ...safe }) => safe)
      : undefined,
    aiFeatureRouting: includeSettings ? data.aiFeatureRouting : undefined,
    appearance: includeSettings ? data.appearance : undefined,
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
  canvasItems: CanvasItem[];
  creativeCanvases?: CreativeCanvasDoc[];
  chatThreads: ChatThread[];
  chatFolders?: ChatFolder[];
  chatTags?: ChatTag[];
  archiveRecords: ArchiveRecord[];
  archiveProjects?: ArchiveProject[];
  archiveFolders?: ArchiveFolder[];
  archiveTags?: ArchiveTag[];
  creativePreview?: CreativePreviewData;
  aiSummaries?: AiSummaryRecord[];
  aiConnections?: AiConnectionProfile[];
  aiFeatureRouting?: AiFeatureRouting[];
  appearance?: AppearanceMode;
}

export async function parseBackupImportFile(
  file: File,
  language: AppLanguage = 'zh-TW'
): Promise<ParsedBackupPackage> {
  const lower = file.name.toLowerCase();

  if (lower.endsWith('.zip')) {
    const zip = await JSZip.loadAsync(file);
    const jsonFile = zip.file('backup.json');
    if (!jsonFile) {
      throw new Error(
        language === 'en'
          ? 'ZIP backup is missing backup.json and cannot be verified.'
          : 'ZIP 備份檔缺少 backup.json，無法驗證內容結構。'
      );
    }
    const rawJson = await jsonFile.async('string');
    const parsed = JSON.parse(rawJson) as WorkspaceExportBundle;
    if (parsed.appName !== 'Messy Inspiration') {
      throw new Error(
        language === 'en'
          ? 'File is not a valid Messy Inspiration backup.'
          : '檔案不是有效的 Messy Inspiration 備份格式。'
      );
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

    return {
      format: 'zip',
      canvasItems,
      creativeCanvases,
      chatThreads,
      chatFolders: parsed.chatFolders,
      chatTags: parsed.chatTags,
      archiveRecords: parsed.archiveRecords ?? [],
      archiveProjects: parsed.archiveProjects,
      archiveFolders: parsed.archiveFolders,
      archiveTags: parsed.archiveTags,
      creativePreview: parsed.creativePreview,
      aiSummaries: parsed.aiSummaries,
      aiConnections: parsed.aiConnections as AiConnectionProfile[] | undefined,
      aiFeatureRouting: parsed.aiFeatureRouting,
      appearance: parsed.appearance,
    };
  }

  if (lower.endsWith('.txt')) {
    const text = await file.text();
    if (!text.trim()) {
      throw new Error(
        language === 'en'
          ? 'Plain-text file is empty and contains nothing to import.'
          : '純文字檔案為空，沒有可匯入的內容。'
      );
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
    throw new Error(
      language === 'en'
        ? 'Invalid JSON format. Please make sure the file is not corrupted.'
        : 'JSON 格式無效，請確認檔案未損毀。'
    );
  }

  if (!parsed || parsed.appName !== 'Messy Inspiration') {
    throw new Error(
      language === 'en'
        ? 'JSON file is missing the Messy Inspiration identifier.'
        : 'JSON 檔案缺少 Messy Inspiration 識別欄位，無法匯入。'
    );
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

  return {
    format: 'json',
    canvasItems,
    creativeCanvases,
    chatThreads,
    chatFolders: parsed.chatFolders,
    chatTags: parsed.chatTags,
    archiveRecords: parsed.archiveRecords ?? [],
    archiveProjects: parsed.archiveProjects,
    archiveFolders: parsed.archiveFolders,
    archiveTags: parsed.archiveTags,
    creativePreview: parsed.creativePreview,
    aiSummaries: parsed.aiSummaries,
    aiConnections: parsed.aiConnections as AiConnectionProfile[] | undefined,
    aiFeatureRouting: parsed.aiFeatureRouting,
    appearance: parsed.appearance,
  };
}

export interface ApplyImportSelection {
  selectedCanvasIds: string[];
  selectedThreadIds: string[];
  selectedArchiveIds: string[];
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

  const existingCanvasMap = new Map(existing.canvasItems.map((i) => [i.id, i]));
  const existingThreadMap = new Map(existing.chatThreads.map((t) => [t.id, t]));
  const existingArchiveMap = new Map(existing.archiveRecords.map((a) => [a.id, a]));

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
  if (pkg.chatFolders?.length) {
    const existingIds = new Set(existing.chatFolders.map((f) => f.id));
    const merged = [
      ...existing.chatFolders,
      ...pkg.chatFolders.filter((f) => !existingIds.has(f.id)),
    ];
    await saveChatFolders(merged);
  }
  if (pkg.chatTags?.length) {
    const existingIds = new Set(existing.chatTags.map((tg) => tg.id));
    const merged = [
      ...existing.chatTags,
      ...pkg.chatTags.filter((tg) => !existingIds.has(tg.id)),
    ];
    await saveChatTags(merged);
  }

  // 3. External AI Archive Records
  for (const rec of pkg.archiveRecords) {
    if (!selection.selectedArchiveIds.includes(rec.id)) continue;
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

  // 3b. Archive Projects, Folders, Tags
  if (pkg.archiveProjects?.length) {
    const existingIds = new Set(existing.archiveProjects.map((p) => p.id));
    const merged = [
      ...existing.archiveProjects,
      ...pkg.archiveProjects.filter((p) => !existingIds.has(p.id)),
    ];
    await saveArchiveProjects(merged);
  }
  if (pkg.archiveFolders?.length) {
    const existingIds = new Set(existing.archiveFolders.map((f) => f.id));
    const merged = [
      ...existing.archiveFolders,
      ...pkg.archiveFolders.filter((f) => !existingIds.has(f.id)),
    ];
    await saveArchiveFolders(merged);
  }
  if (pkg.archiveTags?.length) {
    const existingIds = new Set(existing.archiveTags.map((tg) => tg.id));
    const merged = [
      ...existing.archiveTags,
      ...pkg.archiveTags.filter((tg) => !existingIds.has(tg.id)),
    ];
    await saveArchiveTags(merged);
  }

  // 4. Creative Preview & Mode 2 AI Summaries
  if (selection.includePreview && pkg.creativePreview) {
    if (selection.conflictStrategy === 'replace') {
      await saveCreativePreview(pkg.creativePreview);
      report.updated++;
    } else if (selection.conflictStrategy === 'merge') {
      const prev = existing.creativePreview;
      await saveCreativePreview({
        ...prev,
        conceptTitle: prev.conceptTitle || pkg.creativePreview.conceptTitle,
        conceptSummary: prev.conceptSummary || pkg.creativePreview.conceptSummary,
        fragments:
          prev.fragments.length >= pkg.creativePreview.fragments.length
            ? prev.fragments
            : pkg.creativePreview.fragments,
        updatedAt: Date.now(),
      });
      report.updated++;
    } else {
      report.skipped++;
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
  }

  return report;
}
