import JSZip from 'jszip';
import {
  AiConnectionProfile,
  AiFeatureRouting,
  AiSummaryRecord,
  AppearanceMode,
  ArchiveRecord,
  CanvasItem,
  ChatThread,
  CreativePreviewData,
  ExportCategory,
  ExportFormat,
  ExportScope,
  ImportConflictStrategy,
  SerializedBlobPayload,
  WorkspaceExportBundle,
} from '../types/models';
import {
  initializeWorkspaceStorage,
  saveAiConnectionProfile,
  saveAiFeatureRouting,
  saveAiSummary,
  saveAppearanceMode,
  saveArchiveRecord,
  saveCanvasItem,
  saveChatThread,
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
  selectedThreadIds?: string[];
  selectedArchiveIds?: string[];
}

export async function exportWorkspaceData(options: ExportOptions): Promise<{
  blob: Blob;
  filename: string;
}> {
  const data = await initializeWorkspaceStorage();
  const includeCanvas = options.categories.includes('canvas');
  const includeChat = options.categories.includes('chat');
  const includeArchive = options.categories.includes('archive');
  const includePreview = options.categories.includes('preview');
  const includeSettings = options.categories.includes('settings');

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
    sections.push(`Messy Inspiration 匯出紀錄 (${new Date().toLocaleString('zh-TW')})`);
    sections.push('====================================================');

    if (filteredCanvas.length > 0) {
      sections.push('\n[Messy Space 畫布素材]');
      filteredCanvas.forEach((c) => {
        sections.push(
          `\n- (${c.type}) ${c.title || c.fileName || '未命名'}\n  ${
            c.content || c.textPreview || c.url || ''
          }`
        );
      });
    }

    if (filteredThreads.length > 0) {
      sections.push('\n\n[Chat with buddies 對話]');
      filteredThreads.forEach((t) => {
        sections.push(`\n## ${t.title}${t.isArchived ? '（已封存）' : ''}`);
        t.messages.forEach((m) => {
          sections.push(
            `[${m.role === 'user' ? '你' : '夥伴'}] ${m.content}`
          );
        });
      });
    }

    if (filteredArchive.length > 0) {
      sections.push('\n\n[AI 對話紀錄庫（外部導入）]');
      filteredArchive.forEach((a) => {
        sections.push(`\n## ${a.title} (${a.sourcePlatform ?? 'other'})`);
        if (a.userNotes) sections.push(`個人備註：${a.userNotes}`);
        a.rawMessages.forEach((m) => {
          sections.push(`[${m.speakerName || m.role}] ${m.content}`);
        });
      });
    }

    if (includePreview) {
      sections.push('\n\n[Creative Preview]');
      sections.push(`標題：${data.creativePreview.conceptTitle}`);
      sections.push(`概念：${data.creativePreview.conceptSummary}`);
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

    const bundle: WorkspaceExportBundle = {
      exportVersion: 2,
      exportedAt: new Date().toISOString(),
      appName: 'Messy Inspiration',
      scope: options.scope,
      categories: options.categories,
      canvasItems: serializedCanvas,
      chatThreads: serializedThreads,
      archiveRecords: filteredArchive,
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

  const bundle: WorkspaceExportBundle = {
    exportVersion: 2,
    exportedAt: new Date().toISOString(),
    appName: 'Messy Inspiration',
    scope: options.scope,
    categories: options.categories,
    canvasItems: serializedCanvas,
    chatThreads: serializedThreads,
    archiveRecords: filteredArchive,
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
  chatThreads: ChatThread[];
  archiveRecords: ArchiveRecord[];
  creativePreview?: CreativePreviewData;
  aiSummaries?: AiSummaryRecord[];
  aiConnections?: AiConnectionProfile[];
  aiFeatureRouting?: AiFeatureRouting[];
  appearance?: AppearanceMode;
}

export async function parseBackupImportFile(file: File): Promise<ParsedBackupPackage> {
  const lower = file.name.toLowerCase();

  if (lower.endsWith('.zip')) {
    const zip = await JSZip.loadAsync(file);
    const jsonFile = zip.file('backup.json');
    if (!jsonFile) {
      throw new Error('ZIP 備份檔缺少 backup.json，無法驗證內容結構。');
    }
    const rawJson = await jsonFile.async('string');
    const parsed = JSON.parse(rawJson) as WorkspaceExportBundle;
    if (parsed.appName !== 'Messy Inspiration') {
      throw new Error('檔案不是有效的 Messy Inspiration 備份格式。');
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

    return {
      format: 'zip',
      canvasItems,
      chatThreads,
      archiveRecords: parsed.archiveRecords ?? [],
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
      throw new Error('純文字檔案為空，沒有可匯入的內容。');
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
    throw new Error('JSON 格式無效，請確認檔案未損毀。');
  }

  if (!parsed || parsed.appName !== 'Messy Inspiration') {
    throw new Error('JSON 檔案缺少 Messy Inspiration 識別欄位，無法匯入。');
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

  return {
    format: 'json',
    canvasItems,
    chatThreads,
    archiveRecords: parsed.archiveRecords ?? [],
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
      // merge: keep existing binary blob if imported omits it, update newer or fill gaps
      await saveCanvasItem({
        ...prev,
        ...item,
        blob: item.blob ?? prev.blob,
        updatedAt: Math.max(prev.updatedAt, item.updatedAt),
      });
      report.updated++;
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
