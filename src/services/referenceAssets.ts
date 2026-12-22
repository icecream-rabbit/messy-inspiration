import {
  ReferenceAssetRecord,
  ResearchRecord,
  SourceReferenceRecord,
} from '../types/models';

export const ALLOWED_BULK_IMAGE_EXTENSIONS = new Set([
  'jpg',
  'jpeg',
  'png',
  'webp',
  'gif',
  'bmp',
  'avif',
  'svg',
  'tif',
  'tiff',
]);

export function isSupportedImageFile(file: File | { name: string; type?: string }): boolean {
  const mime = (file.type || '').toLowerCase();
  if (mime.startsWith('image/')) return true;
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  return ALLOWED_BULK_IMAGE_EXTENSIONS.has(ext);
}

export function isSupportedResearchImportFile(file: File | { name: string; type?: string }): boolean {
  if (isSupportedImageFile(file)) return true;
  const mime = (file.type || '').toLowerCase();
  if (
    mime === 'application/pdf' ||
    mime === 'application/json' ||
    mime === 'text/plain' ||
    mime === 'text/csv' ||
    mime === 'text/markdown'
  ) {
    return true;
  }
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  return ['pdf', 'txt', 'md', 'markdown', 'json', 'csv'].includes(ext);
}

/**
 * Computes SHA-256 content hash for reliable duplicate detection.
 * Streams/reads one Blob at a time — never holds an entire batch in RAM.
 */
export async function computeBlobSha256(blob: Blob): Promise<string> {
  const buf = await blob.arrayBuffer();
  if (typeof crypto !== 'undefined' && crypto.subtle?.digest) {
    const hashBuf = await crypto.subtle.digest('SHA-256', buf);
    const bytes = new Uint8Array(hashBuf);
    let hex = '';
    for (let i = 0; i < bytes.length; i++) {
      hex += bytes[i].toString(16).padStart(2, '0');
    }
    return hex;
  }
  // Fallback deterministic FNV-1a 64-bit style digest for non-secure test contexts
  const bytes = new Uint8Array(buf);
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < bytes.length; i++) {
    h1 ^= bytes[i];
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= bytes[bytes.length - 1 - i];
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `fnv_${bytes.length.toString(16)}_${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

/**
 * Optionally creates a lightweight thumbnail Blob for gallery display.
 * NEVER modifies, resizes, or replaces the original Blob stored separately.
 */
export async function createOptionalImageThumbnail(
  blob: Blob,
  maxEdge = 360
): Promise<{ thumbnailBlob?: Blob; width?: number; height?: number }> {
  if (
    typeof document === 'undefined' ||
    typeof createImageBitmap !== 'function'
  ) {
    return {};
  }
  if ((blob.type || '').toLowerCase() === 'image/svg+xml') {
    return {};
  }
  let bitmap: ImageBitmap | null = null;
  try {
    bitmap = await createImageBitmap(blob);
    const width = bitmap.width;
    const height = bitmap.height;
    if (width <= maxEdge && height <= maxEdge) {
      return { width, height };
    }
    const scale = maxEdge / Math.max(width, height);
    const targetW = Math.max(1, Math.round(width * scale));
    const targetH = Math.max(1, Math.round(height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return { width, height };
    ctx.drawImage(bitmap, 0, 0, targetW, targetH);
    const thumbnailBlob = await new Promise<Blob | undefined>((resolve) => {
      canvas.toBlob(
        (b) => resolve(b ?? undefined),
        'image/webp',
        0.72
      );
    });
    return { thumbnailBlob, width, height };
  } catch {
    return {};
  } finally {
    bitmap?.close();
  }
}

export interface AssetReferenceCountResult {
  assetId: string;
  activeTrackerRefs: number;
  trashedTrackerRefs: number;
  activeResearchRefs: number;
  trashedResearchRefs: number;
  totalRefs: number;
  isShared: boolean;
}

/**
 * Safe ownership / reference counting check across BOTH Source & Reference Tracker
 * and AI Research Library (including trashed records so recovery stays intact).
 */
export function countAssetOwnership(
  assetId: string,
  sourceReferences: SourceReferenceRecord[],
  researchRecords: ResearchRecord[],
  excludeRefIds: ReadonlySet<string> = new Set(),
  excludeResearchIds: ReadonlySet<string> = new Set()
): AssetReferenceCountResult {
  let activeTrackerRefs = 0;
  let trashedTrackerRefs = 0;
  let activeResearchRefs = 0;
  let trashedResearchRefs = 0;

  for (const ref of sourceReferences) {
    if (excludeRefIds.has(ref.id)) continue;
    if (ref.assetId === assetId) {
      if (ref.isDeleted) trashedTrackerRefs += 1;
      else activeTrackerRefs += 1;
    }
  }
  for (const rec of researchRecords) {
    if (excludeResearchIds.has(rec.id)) continue;
    if (rec.assetId === assetId) {
      if (rec.isDeleted) trashedResearchRefs += 1;
      else activeResearchRefs += 1;
    }
  }

  const totalRefs =
    activeTrackerRefs +
    trashedTrackerRefs +
    activeResearchRefs +
    trashedResearchRefs;
  return {
    assetId,
    activeTrackerRefs,
    trashedTrackerRefs,
    activeResearchRefs,
    trashedResearchRefs,
    totalRefs,
    isShared: totalRefs > 0,
  };
}

export interface PendingBulkImageItem {
  queueId: string;
  file: File;
  fileName: string;
  size: number;
  mimeType: string;
  hash?: string;
  status: 'pending' | 'hashing' | 'duplicate' | 'importing' | 'done' | 'skipped' | 'error';
  duplicateOfTitle?: string;
  duplicateReason?: 'existing' | 'in_batch';
  errorMessage?: string;
}

export interface BulkImportProgress {
  total: number;
  processed: number;
  succeeded: number;
  skipped: number;
  failed: number;
  currentFileName: string;
  status: 'idle' | 'scanning' | 'importing' | 'completed' | 'cancelled';
  failedFiles: Array<{ fileName: string; reason: string }>;
}

/**
 * Processes a large batch of image files (e.g., 1,127+) with bounded concurrency
 * so browser memory stays bounded and one bad file never aborts the entire batch.
 * Never alters, resizes, or silently compresses the original image Blob.
 */
export async function runBulkImageImportQueue(params: {
  items: PendingBulkImageItem[];
  existingReferences: SourceReferenceRecord[];
  defaultCategory?: string;
  defaultFolder?: string;
  defaultTags?: string[];
  skipDuplicates?: boolean;
  concurrency?: number;
  signal?: AbortSignal;
  saveAsset: (asset: ReferenceAssetRecord) => Promise<void>;
  hasAsset: (assetId: string) => Promise<boolean>;
  saveReference: (record: SourceReferenceRecord) => Promise<void>;
  onProgress?: (progress: BulkImportProgress) => void;
}): Promise<{
  progress: BulkImportProgress;
  createdRecords: SourceReferenceRecord[];
  updatedItems: PendingBulkImageItem[];
}> {
  const {
    items,
    existingReferences,
    defaultCategory = '',
    defaultFolder = '',
    defaultTags = [],
    skipDuplicates = true,
    signal,
    saveAsset,
    hasAsset,
    saveReference,
    onProgress,
  } = params;
  const concurrency = Math.max(1, Math.min(params.concurrency ?? 3, 6));

  const existingHashes = new Set<string>();
  for (const ref of existingReferences) {
    if (!ref.isDeleted && ref.contentHash) {
      existingHashes.add(ref.contentHash);
    }
  }
  const seenInBatch = new Set<string>();

  const progress: BulkImportProgress = {
    total: items.length,
    processed: 0,
    succeeded: 0,
    skipped: 0,
    failed: 0,
    currentFileName: '',
    status: 'importing',
    failedFiles: [],
  };
  const createdRecords: SourceReferenceRecord[] = [];
  const updatedItems = items.map((item) => ({ ...item }));

  let nextIdx = 0;

  const worker = async () => {
    while (true) {
      if (signal?.aborted) {
        progress.status = 'cancelled';
        return;
      }
      const idx = nextIdx++;
      if (idx >= updatedItems.length) return;
      const item = updatedItems[idx];

      progress.currentFileName = item.fileName;
      item.status = 'importing';
      onProgress?.({ ...progress, failedFiles: progress.failedFiles.slice() });

      try {
        if (!isSupportedImageFile(item.file)) {
          throw new Error('Unsupported image format');
        }
        if (item.file.size === 0) {
          throw new Error('Empty file (0 bytes)');
        }

        const hash = item.hash || (await computeBlobSha256(item.file));
        item.hash = hash;

        const isExistingDup = existingHashes.has(hash);
        const isBatchDup = seenInBatch.has(hash);
        if ((isExistingDup || isBatchDup) && skipDuplicates) {
          item.status = 'skipped';
          item.duplicateReason = isExistingDup ? 'existing' : 'in_batch';
          progress.skipped += 1;
          progress.processed += 1;
          onProgress?.({ ...progress, failedFiles: progress.failedFiles.slice() });
          continue;
        }

        seenInBatch.add(hash);

        const assetId = `asset_${hash}`;
        const existsInStore = await hasAsset(assetId);
        if (!existsInStore) {
          const thumbInfo = await createOptionalImageThumbnail(item.file, 360);
          const asset: ReferenceAssetRecord = {
            id: assetId,
            hash,
            blob: item.file,
            thumbnailBlob: thumbInfo.thumbnailBlob,
            mimeType: item.file.type || 'application/octet-stream',
            fileName: item.fileName,
            size: item.file.size,
            width: thumbInfo.width,
            height: thumbInfo.height,
            createdAt: Date.now(),
          };
          await saveAsset(asset);
        }

        const now = Date.now();
        const record: SourceReferenceRecord = {
          id: `ref_${now}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
          title: item.fileName.replace(/\.[^.]+$/, ''),
          sourceUrl: '',
          creator: '',
          publisherOrPlatform: '',
          publicationDate: '',
          dateAdded: now + idx,
          updatedAt: now + idx,
          category: defaultCategory.trim(),
          folderName: defaultFolder.trim() || undefined,
          referenceType: 'image',
          imageFileName: item.fileName,
          imageMimeType: item.file.type || 'image/png',
          assetId,
          contentHash: hash,
          fileSize: item.file.size,
          notes: '',
          tags: defaultTags.filter(Boolean),
          copyrightStatus: 'unknown',
          usagePermission: 'unknown',
          commercialUse: 'unknown',
          attribution: 'unknown',
          rightsNotes: '',
          linkStatus: 'not_checked',
          linkedMessyItemIds: [],
          linkedCanvasIds: [],
        };

        await saveReference(record);
        existingHashes.add(hash);
        createdRecords.push(record);
        item.status = 'done';
        progress.succeeded += 1;
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        item.status = 'error';
        item.errorMessage = message;
        progress.failed += 1;
        progress.failedFiles.push({ fileName: item.fileName, reason: message });
      } finally {
        progress.processed += 1;
        onProgress?.({ ...progress, failedFiles: progress.failedFiles.slice() });
      }
    }
  };

  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  if (signal?.aborted) {
    progress.status = 'cancelled';
  } else {
    progress.status = 'completed';
    progress.currentFileName = '';
  }
  onProgress?.({ ...progress, failedFiles: progress.failedFiles.slice() });

  return { progress, createdRecords, updatedItems };
}

/**
 * Generates a short excerpt for plain-text/markdown/JSON/CSV files imported into Research Library.
 */
export async function extractSafeTextExcerptFromFile(
  file: File,
  maxChars = 16000
): Promise<string> {
  const mime = (file.type || '').toLowerCase();
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (
    mime.startsWith('text/') ||
    mime === 'application/json' ||
    ['txt', 'md', 'markdown', 'csv', 'json'].includes(ext)
  ) {
    try {
      const slice = file.slice(0, maxChars * 4);
      const text = await slice.text();
      return text.slice(0, maxChars);
    } catch {
      return '';
    }
  }
  return '';
}

/**
 * Resolves the display Blob for a SourceReferenceRecord (supports both legacy inline `imageBlob`
 * and new content-addressed `referenceAssets`).
 */
export function getReferenceDisplayBlob(
  record: SourceReferenceRecord,
  asset?: ReferenceAssetRecord,
  preferThumbnail = false
): Blob | undefined {
  if (preferThumbnail && asset?.thumbnailBlob) return asset.thumbnailBlob;
  if (asset?.blob) return asset.blob;
  return record.imageBlob;
}

export function getResearchDisplayBlob(
  record: ResearchRecord,
  asset?: ReferenceAssetRecord,
  preferThumbnail = false
): Blob | undefined {
  if (preferThumbnail && asset?.thumbnailBlob) return asset.thumbnailBlob;
  if (asset?.blob) return asset.blob;
  return record.attachmentBlob;
}
