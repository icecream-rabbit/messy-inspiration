import {
  MigrationBatchAction,
  MigrationBatchItem,
  MigrationBatchRecord,
  MigrationDirection,
  MigrationProvenance,
  MigrationSourceWorkspace,
  ReferenceAssetRecord,
  ResearchMigratedExtras,
  ResearchRecord,
  SourceReferenceMigratedExtras,
  SourceReferenceRecord,
  WorkspaceMode,
} from '../types/models';
import {
  createBlankReferenceRecord,
  createBlankResearchRecord,
  createDefaultResearchBuddyAccess,
} from '../utils/referenceUtils';
import { applyFolderHierarchyPolicy } from './bulkImportParsers';
import {
  computeDeterministicDigest,
  createMigrationOverwriteSnapshot,
  FORBIDDEN_TRACKER_KEYS,
  mergeResearchBuddyAccessNonWidening,
  sanitizeFolderPath,
  sanitizeResearchRecordForRestore,
  sanitizeSourceReferenceForRestore,
  validateMigrationOverwriteSnapshot,
  validateResearchMigratedExtras,
  validateSourceReferenceMigratedExtras,
} from './migrationMetadata';
import { countAssetOwnership } from './referenceAssets';

// ---------------------------------------------------------------------------
// ZERO AI IMPORTS GUARANTEE (Q1):
// This module never imports AI Buddy, local model clients, research AI services,
// API keys, or network fetchers. It operates strictly on local records.
// ---------------------------------------------------------------------------

export type MigrationDuplicatePolicy = 'skip' | 'update_existing' | 'keep_both';

export type MigrationMappingKind = 'direct' | 'migratedExtras' | 'excluded';

export interface MigrationFieldMappingEntry {
  sourceField: string;
  destinationField: string;
  kind: MigrationMappingKind;
  reason?: string;
}

export interface MigrationPlanItem {
  sourceRecordId: string;
  sourceTitle: string;
  action: 'create' | 'update' | 'skip';
  matchedDestinationId?: string;
  matchReason?:
    | 'linked_id'
    | 'reverse_link'
    | 'provenance'
    | 'content_hash'
    | 'source_url';
  folderPath?: string[];
  folderName?: string;
  sharedAssetId?: string;
  unmappedFieldCount: number;
  excludedFieldNames: string[];
}

export interface MigrationPlanSummary {
  totalSource: number;
  createCount: number;
  updateCount: number;
  skipCount: number;
  sharedAssetsReused: number;
  excludedAiFieldRecords: number;
}

export interface WorkspaceMigrationPlan {
  direction: MigrationDirection;
  sourceWorkspace: MigrationSourceWorkspace;
  destinationWorkspace: MigrationSourceWorkspace;
  duplicatePolicy: MigrationDuplicatePolicy;
  flattenFolders: boolean;
  currentMode: WorkspaceMode;
  fieldMatrix: MigrationFieldMappingEntry[];
  items: MigrationPlanItem[];
  summary: MigrationPlanSummary;
  warnings: string[];
}

export interface MigrationExecutionResult {
  batch: MigrationBatchRecord;
  allBatches: MigrationBatchRecord[];
  createdTrackerRecords: SourceReferenceRecord[];
  updatedTrackerRecords: SourceReferenceRecord[];
  createdResearchRecords: ResearchRecord[];
  updatedResearchRecords: ResearchRecord[];
  warnings: string[];
}

export interface MigrationVerificationReport {
  ok: boolean;
  batchId: string;
  direction: MigrationDirection;
  expectedCreated: number;
  actualCreated: number;
  expectedUpdated: number;
  actualUpdated: number;
  timestampMismatches: number;
  missingAssets: number;
  assetHashMismatches: number;
  forbiddenAiLeaks: number;
  nonFalseBuddyNewRecords: number;
  issues: string[];
}

export interface MigrationRollbackResult {
  batch: MigrationBatchRecord;
  allBatches: MigrationBatchRecord[];
  deletedTrackerIds: string[];
  deletedResearchIds: string[];
  restoredTrackerRecords: SourceReferenceRecord[];
  restoredResearchRecords: ResearchRecord[];
  protectedIds: string[];
  skippedIds: string[];
  orphanSafeAssetIdsToKeep: string[];
  unreferencedAssetIds: string[];
  warnings: string[];
}

// ---------------------------------------------------------------------------
// Field Mapping Matrix (Transparent UI & Verification Contract)
// ---------------------------------------------------------------------------

export function getMigrationFieldMappingMatrix(
  direction: MigrationDirection
): MigrationFieldMappingEntry[] {
  if (direction === 'tracker_to_research') {
    return [
      { sourceField: 'title', destinationField: 'title', kind: 'direct' },
      { sourceField: 'sourceUrl', destinationField: 'sourceUrl', kind: 'direct' },
      { sourceField: 'creator', destinationField: 'authorOrCreator', kind: 'direct' },
      { sourceField: 'publisherOrPlatform', destinationField: 'sourceName', kind: 'direct' },
      { sourceField: 'publicationDate', destinationField: 'publicationDate', kind: 'direct' },
      { sourceField: 'referenceType', destinationField: 'sourceType', kind: 'direct' },
      { sourceField: 'category', destinationField: 'category', kind: 'direct' },
      { sourceField: 'folderName / folderPath', destinationField: 'folderName / folderPath', kind: 'direct' },
      { sourceField: 'tags', destinationField: 'tags', kind: 'direct' },
      { sourceField: 'notes', destinationField: 'userNotes', kind: 'direct' },
      { sourceField: 'rightsNotes', destinationField: 'licenseDetails', kind: 'direct' },
      { sourceField: 'copyrightStatus', destinationField: 'copyrightStatus', kind: 'direct' },
      { sourceField: 'usagePermission', destinationField: 'usagePermission', kind: 'direct' },
      { sourceField: 'assetId / contentHash / fileSize', destinationField: 'assetId / contentHash / attachmentSize', kind: 'direct' },
      { sourceField: 'dateAdded / updatedAt', destinationField: 'dateAdded / updatedAt (verbatim)', kind: 'direct' },
      { sourceField: 'linkedMessyItemIds / linkedCanvasIds', destinationField: 'linkedMessyItemIds / linkedCanvasIds', kind: 'direct' },
      { sourceField: 'commercialUse', destinationField: 'migratedExtras.commercialUse', kind: 'migratedExtras' },
      { sourceField: 'attribution', destinationField: 'migratedExtras.attribution', kind: 'migratedExtras' },
      { sourceField: 'linkStatus / linkCheckedAt / linkStatusDetail', destinationField: 'migratedExtras.linkStatus*', kind: 'migratedExtras' },
      { sourceField: 'detachedFromFile', destinationField: 'migratedExtras.detachedFromFile', kind: 'migratedExtras' },
      { sourceField: '(none)', destinationField: 'buddyAccess (all false on new records)', kind: 'excluded', reason: 'Strict opt-in privacy invariant' },
    ];
  }

  return [
    { sourceField: 'title', destinationField: 'title', kind: 'direct' },
    { sourceField: 'sourceUrl', destinationField: 'sourceUrl', kind: 'direct' },
    { sourceField: 'authorOrCreator', destinationField: 'creator', kind: 'direct' },
    { sourceField: 'sourceName', destinationField: 'publisherOrPlatform', kind: 'direct' },
    { sourceField: 'publicationDate', destinationField: 'publicationDate', kind: 'direct' },
    { sourceField: 'sourceType', destinationField: 'referenceType', kind: 'direct' },
    { sourceField: 'category', destinationField: 'category', kind: 'direct' },
    { sourceField: 'folderName / folderPath', destinationField: 'folderName / folderPath', kind: 'direct' },
    { sourceField: 'tags', destinationField: 'tags', kind: 'direct' },
    { sourceField: 'userNotes', destinationField: 'notes', kind: 'direct' },
    { sourceField: 'licenseDetails', destinationField: 'rightsNotes', kind: 'direct' },
    { sourceField: 'copyrightStatus', destinationField: 'copyrightStatus', kind: 'direct' },
    { sourceField: 'usagePermission', destinationField: 'usagePermission', kind: 'direct' },
    { sourceField: 'assetId / contentHash / attachmentSize', destinationField: 'assetId / contentHash / fileSize', kind: 'direct' },
    { sourceField: 'dateAdded / updatedAt', destinationField: 'dateAdded / updatedAt (verbatim)', kind: 'direct' },
    { sourceField: 'linkedMessyItemIds / linkedCanvasIds', destinationField: 'linkedMessyItemIds / linkedCanvasIds', kind: 'direct' },
    { sourceField: 'periodDescribed / regionContext / subject', destinationField: 'migratedExtras.*', kind: 'migratedExtras' },
    { sourceField: 'originalContent', destinationField: 'migratedExtras.originalContent', kind: 'migratedExtras' },
    { sourceField: 'licenseDetails / attributionText', destinationField: 'migratedExtras.*', kind: 'migratedExtras' },
    { sourceField: 'verificationStatus / evidenceStrength / sourceOriginKind', destinationField: 'migratedExtras.*', kind: 'migratedExtras' },
    { sourceField: 'relatedRecordIds', destinationField: 'migratedExtras.relatedRecordIds', kind: 'migratedExtras' },
    { sourceField: 'aiEvaluation', destinationField: 'EXCLUDED', kind: 'excluded', reason: 'Q3: AI evaluations never enter Tracker' },
    { sourceField: 'aiCopyrightAssessment', destinationField: 'EXCLUDED', kind: 'excluded', reason: 'Q3: AI copyright assessments never enter Tracker' },
    { sourceField: 'buddyAccess', destinationField: 'EXCLUDED', kind: 'excluded', reason: 'Q3: AI Buddy permissions do not apply to Tracker' },
  ];
}

// ---------------------------------------------------------------------------
// Internal Helpers
// ---------------------------------------------------------------------------

function createMigrationBatchId(now: number): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `mig_${now}_${rand}`;
}

function createMigratedRecordId(prefix: 'ref' | 'res', sourceId: string, batchId: string, idx: number): string {
  const cleanSrc = sourceId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) || 'rec';
  const shortBatch = batchId.replace(/[^a-zA-Z0-9_-]/g, '').slice(-10);
  return `${prefix}_mig_${cleanSrc}_${shortBatch}_${idx}`;
}

function normalizeUrlForMatch(rawUrl: string | undefined): string {
  if (!rawUrl) return '';
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    const path = parsed.pathname.replace(/\/+$/, '');
    return `${parsed.protocol}//${parsed.host.toLowerCase()}${path}${parsed.search}`;
  } catch {
    return trimmed.toLowerCase().replace(/\/+$/, '');
  }
}

function normalizeHashForMatch(rawHash: string | undefined): string {
  return (rawHash ?? '').trim().toLowerCase();
}

function computeFolderFields(
  sourceFolderName: string | undefined,
  sourceFolderPath: string[] | undefined,
  flattenFolders: boolean,
  warnings?: string[]
): { folderPath?: string[]; folderName?: string } {
  const sanitizedPath = sanitizeFolderPath(sourceFolderPath, warnings, 'migration.folderPath');
  const trimmedName = (sourceFolderName ?? '').trim();

  let segments: string[] | undefined = sanitizedPath;
  if ((!segments || segments.length === 0) && trimmedName) {
    const split = trimmedName
      .split(/\s*\/\s*/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (split.length > 0) {
      segments = sanitizeFolderPath(split, warnings, 'migration.folderName');
    }
  }

  if (!segments || segments.length === 0) {
    return trimmedName ? { folderName: trimmedName } : {};
  }

  return applyFolderHierarchyPolicy(segments, flattenFolders);
}

function computeTrackerContentDigest(rec: SourceReferenceRecord): string {
  return computeDeterministicDigest({
    title: rec.title,
    sourceUrl: rec.sourceUrl,
    creator: rec.creator,
    publisherOrPlatform: rec.publisherOrPlatform,
    publicationDate: rec.publicationDate,
    dateAdded: rec.dateAdded,
    updatedAt: rec.updatedAt,
    category: rec.category,
    referenceType: rec.referenceType,
    assetId: rec.assetId,
    contentHash: rec.contentHash,
    fileSize: rec.fileSize,
    folderName: rec.folderName,
    folderPath: rec.folderPath,
    detachedFromFile: rec.detachedFromFile,
    notes: rec.notes,
    tags: rec.tags,
    copyrightStatus: rec.copyrightStatus,
    usagePermission: rec.usagePermission,
    commercialUse: rec.commercialUse,
    attribution: rec.attribution,
    rightsNotes: rec.rightsNotes,
    linkStatus: rec.linkStatus,
    linkCheckedAt: rec.linkCheckedAt,
    linkStatusDetail: rec.linkStatusDetail,
    linkedResearchRecordId: rec.linkedResearchRecordId,
    migratedExtras: rec.migratedExtras,
    linkedMessyItemIds: rec.linkedMessyItemIds,
    linkedCanvasIds: rec.linkedCanvasIds,
  });
}

function computeResearchContentDigest(rec: ResearchRecord): string {
  return computeDeterministicDigest({
    title: rec.title,
    sourceUrl: rec.sourceUrl,
    sourceName: rec.sourceName,
    sourceType: rec.sourceType,
    publicationDate: rec.publicationDate,
    periodDescribed: rec.periodDescribed,
    authorOrCreator: rec.authorOrCreator,
    regionContext: rec.regionContext,
    subject: rec.subject,
    category: rec.category,
    folderName: rec.folderName,
    folderPath: rec.folderPath,
    tags: rec.tags,
    userNotes: rec.userNotes,
    originalContent: rec.originalContent,
    sourceOriginKind: rec.sourceOriginKind,
    assetId: rec.assetId,
    contentHash: rec.contentHash,
    attachmentFileName: rec.attachmentFileName,
    attachmentMimeType: rec.attachmentMimeType,
    attachmentSize: rec.attachmentSize,
    copyrightStatus: rec.copyrightStatus,
    licenseDetails: rec.licenseDetails,
    attributionText: rec.attributionText,
    usagePermission: rec.usagePermission,
    verificationStatus: rec.verificationStatus,
    evidenceStrength: rec.evidenceStrength,
    relatedRecordIds: rec.relatedRecordIds,
    linkedMessyItemIds: rec.linkedMessyItemIds,
    linkedCanvasIds: rec.linkedCanvasIds,
    linkedSourceReferenceId: rec.linkedSourceReferenceId,
    migratedExtras: rec.migratedExtras,
    dateAdded: rec.dateAdded,
    updatedAt: rec.updatedAt,
  });
}

function valuesEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    return a.every((v, i) => valuesEqual(v, b[i]));
  }
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

function getOverwrittenKeys(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
  candidateKeys: string[]
): string[] {
  const changed: string[] = [];
  for (const key of candidateKeys) {
    if (!valuesEqual(before[key], after[key])) {
      changed.push(key);
    }
  }
  return changed;
}

function buildTrackerToResearchExtras(
  src: SourceReferenceRecord,
  warnings?: string[]
): ResearchMigratedExtras | undefined {
  const raw: Record<string, unknown> = {
    commercialUse: src.commercialUse,
    attribution: src.attribution,
    linkStatus: src.linkStatus,
  };
  if (src.linkCheckedAt !== undefined) raw.linkCheckedAt = src.linkCheckedAt;
  if (src.linkStatusDetail) raw.linkStatusDetail = src.linkStatusDetail;
  if (src.detachedFromFile !== undefined) raw.detachedFromFile = src.detachedFromFile;
  if (src.migratedExtras?.extraFields) {
    raw.extraFields = src.migratedExtras.extraFields;
  }
  return validateResearchMigratedExtras(raw, warnings, `trackerToResearchExtras[${src.id}]`);
}

function buildResearchToTrackerExtras(
  src: ResearchRecord,
  warnings?: string[]
): SourceReferenceMigratedExtras | undefined {
  const raw: Record<string, unknown> = {};
  if (src.periodDescribed) raw.periodDescribed = src.periodDescribed;
  if (src.regionContext) raw.regionContext = src.regionContext;
  if (src.subject) raw.subject = src.subject;
  if (src.originalContent) raw.originalContent = src.originalContent;
  if (src.licenseDetails) raw.licenseDetails = src.licenseDetails;
  if (src.attributionText) raw.attributionText = src.attributionText;
  if (src.verificationStatus) raw.verificationStatus = src.verificationStatus;
  if (src.evidenceStrength) raw.evidenceStrength = src.evidenceStrength;
  if (src.sourceOriginKind) raw.sourceOriginKind = src.sourceOriginKind;
  if (src.relatedRecordIds.length > 0) raw.relatedRecordIds = [...src.relatedRecordIds];
  if (src.migratedExtras?.extraFields) {
    raw.extraFields = src.migratedExtras.extraFields;
  }
  return validateSourceReferenceMigratedExtras(
    raw,
    warnings,
    `researchToTrackerExtras[${src.id}]`
  );
}

function countExtraFields(extras: object | undefined): number {
  if (!extras) return 0;
  let n = 0;
  for (const [k, v] of Object.entries(extras)) {
    if (v === undefined || v === null || v === '') continue;
    if (k === 'extraFields' && typeof v === 'object') {
      n += Object.keys(v as Record<string, unknown>).length;
    } else {
      n += 1;
    }
  }
  return n;
}

function listPresentExcludedAiFields(src: ResearchRecord): string[] {
  const excluded: string[] = [];
  if (src.aiEvaluation) excluded.push('aiEvaluation');
  if (src.aiCopyrightAssessment) excluded.push('aiCopyrightAssessment');
  if (src.buddyAccess) excluded.push('buddyAccess');
  return excluded;
}

function hasForbiddenTrackerKeys(rec: SourceReferenceRecord): string[] {
  const hits: string[] = [];
  const raw = rec as unknown as Record<string, unknown>;
  for (const key of FORBIDDEN_TRACKER_KEYS) {
    if (Object.prototype.hasOwnProperty.call(raw, key) && raw[key] !== undefined) {
      hits.push(key);
    }
  }
  if (rec.migratedExtras) {
    const extrasRaw = rec.migratedExtras as unknown as Record<string, unknown>;
    for (const key of FORBIDDEN_TRACKER_KEYS) {
      if (Object.prototype.hasOwnProperty.call(extrasRaw, key) && extrasRaw[key] !== undefined) {
        hits.push(`migratedExtras.${key}`);
      }
    }
    if (rec.migratedExtras.extraFields) {
      for (const key of FORBIDDEN_TRACKER_KEYS) {
        if (
          Object.prototype.hasOwnProperty.call(rec.migratedExtras.extraFields, key)
        ) {
          hits.push(`migratedExtras.extraFields.${key}`);
        }
      }
    }
  }
  return hits;
}

function isBuddyAccessAllFalse(rec: ResearchRecord): boolean {
  const b = rec.buddyAccess;
  if (!b) return false;
  if (
    b.allowRecord ||
    b.allowDocuments ||
    b.allowImages ||
    b.allowNotes ||
    b.allowAiEvaluations
  ) {
    return false;
  }
  if (b.buddyOverrides && Object.keys(b.buddyOverrides).length > 0) {
    return false;
  }
  return true;
}

// ---------------------------------------------------------------------------
// Matching Index Builder (NEVER matches by title alone)
// ---------------------------------------------------------------------------

interface DestMatchResult {
  destId: string;
  reason: NonNullable<MigrationPlanItem['matchReason']>;
}

function buildDestinationIndexesForResearch(dest: ResearchRecord[]) {
  const byId = new Map<string, ResearchRecord>();
  const byLinkedTrackerId = new Map<string, ResearchRecord>();
  const byProvenanceSourceId = new Map<string, ResearchRecord>();
  const byHash = new Map<string, ResearchRecord>();
  const byUrl = new Map<string, ResearchRecord>();

  for (const r of dest) {
    if (r.isDeleted) continue;
    byId.set(r.id, r);
    if (r.linkedSourceReferenceId && !byLinkedTrackerId.has(r.linkedSourceReferenceId)) {
      byLinkedTrackerId.set(r.linkedSourceReferenceId, r);
    }
    if (
      r.migrationProvenance?.sourceWorkspace === 'source_reference_tracker' &&
      !byProvenanceSourceId.has(r.migrationProvenance.sourceRecordId)
    ) {
      byProvenanceSourceId.set(r.migrationProvenance.sourceRecordId, r);
    }
    const h = normalizeHashForMatch(r.contentHash);
    if (h && !byHash.has(h)) byHash.set(h, r);
    const u = normalizeUrlForMatch(r.sourceUrl);
    if (u && !byUrl.has(u)) byUrl.set(u, r);
  }

  return { byId, byLinkedTrackerId, byProvenanceSourceId, byHash, byUrl };
}

function buildDestinationIndexesForTracker(dest: SourceReferenceRecord[]) {
  const byId = new Map<string, SourceReferenceRecord>();
  const byLinkedResearchId = new Map<string, SourceReferenceRecord>();
  const byProvenanceSourceId = new Map<string, SourceReferenceRecord>();
  const byHash = new Map<string, SourceReferenceRecord>();
  const byUrl = new Map<string, SourceReferenceRecord>();

  for (const r of dest) {
    if (r.isDeleted) continue;
    byId.set(r.id, r);
    if (r.linkedResearchRecordId && !byLinkedResearchId.has(r.linkedResearchRecordId)) {
      byLinkedResearchId.set(r.linkedResearchRecordId, r);
    }
    if (
      r.migrationProvenance?.sourceWorkspace === 'research_library' &&
      !byProvenanceSourceId.has(r.migrationProvenance.sourceRecordId)
    ) {
      byProvenanceSourceId.set(r.migrationProvenance.sourceRecordId, r);
    }
    const h = normalizeHashForMatch(r.contentHash);
    if (h && !byHash.has(h)) byHash.set(h, r);
    const u = normalizeUrlForMatch(r.sourceUrl);
    if (u && !byUrl.has(u)) byUrl.set(u, r);
  }

  return { byId, byLinkedResearchId, byProvenanceSourceId, byHash, byUrl };
}

function findResearchMatchForTracker(
  src: SourceReferenceRecord,
  idx: ReturnType<typeof buildDestinationIndexesForResearch>
): DestMatchResult | null {
  if (src.linkedResearchRecordId && idx.byId.has(src.linkedResearchRecordId)) {
    return { destId: src.linkedResearchRecordId, reason: 'linked_id' };
  }
  const rev = idx.byLinkedTrackerId.get(src.id);
  if (rev) return { destId: rev.id, reason: 'reverse_link' };
  const prov = idx.byProvenanceSourceId.get(src.id);
  if (prov) return { destId: prov.id, reason: 'provenance' };
  const h = normalizeHashForMatch(src.contentHash);
  if (h && idx.byHash.has(h)) return { destId: idx.byHash.get(h)!.id, reason: 'content_hash' };
  const u = normalizeUrlForMatch(src.sourceUrl);
  if (u && idx.byUrl.has(u)) return { destId: idx.byUrl.get(u)!.id, reason: 'source_url' };
  return null;
}

function findTrackerMatchForResearch(
  src: ResearchRecord,
  idx: ReturnType<typeof buildDestinationIndexesForTracker>
): DestMatchResult | null {
  if (src.linkedSourceReferenceId && idx.byId.has(src.linkedSourceReferenceId)) {
    return { destId: src.linkedSourceReferenceId, reason: 'linked_id' };
  }
  const rev = idx.byLinkedResearchId.get(src.id);
  if (rev) return { destId: rev.id, reason: 'reverse_link' };
  const prov = idx.byProvenanceSourceId.get(src.id);
  if (prov) return { destId: prov.id, reason: 'provenance' };
  const h = normalizeHashForMatch(src.contentHash);
  if (h && idx.byHash.has(h)) return { destId: idx.byHash.get(h)!.id, reason: 'content_hash' };
  const u = normalizeUrlForMatch(src.sourceUrl);
  if (u && idx.byUrl.has(u)) return { destId: idx.byUrl.get(u)!.id, reason: 'source_url' };
  return null;
}

// ---------------------------------------------------------------------------
// Record Mapping Builders
// ---------------------------------------------------------------------------

function mapTrackerToResearchRecord(params: {
  source: SourceReferenceRecord;
  destinationId: string;
  existing?: ResearchRecord;
  batchId: string;
  migratedAt: number;
  currentMode: WorkspaceMode;
  flattenFolders: boolean;
  warnings: string[];
}): ResearchRecord {
  const { source, destinationId, existing, batchId, migratedAt, currentMode, flattenFolders, warnings } = params;
  const folder = computeFolderFields(source.folderName, source.folderPath, flattenFolders, warnings);
  const extras = buildTrackerToResearchExtras(source, warnings);
  const prevExtras = source.migratedExtras;
  const sourceDigest = computeTrackerContentDigest(source);

  const provenance: MigrationProvenance = {
    batchId,
    sourceWorkspace: 'source_reference_tracker',
    sourceRecordId: source.id,
    direction: 'tracker_to_research',
    migratedAt,
    sourceContentDigest: sourceDigest,
    originalDateAdded: source.dateAdded,
    originalUpdatedAt: source.updatedAt,
    migratedInMode: currentMode,
    unmappedFieldCount: countExtraFields(extras),
    schemaVersion: 1,
  };

  // Q1 / Buddy invariant: new records ALWAYS start with all permissions FALSE;
  // updates preserve existing local permissions via non-widening merge.
  const buddyAccess = existing
    ? mergeResearchBuddyAccessNonWidening(existing.buddyAccess, undefined, warnings)
    : createDefaultResearchBuddyAccess();

  const mapped = createBlankResearchRecord({
    id: destinationId,
    title: source.title,
    sourceUrl: source.sourceUrl,
    sourceName: source.publisherOrPlatform,
    sourceType: source.referenceType,
    publicationDate: source.publicationDate,
    periodDescribed: prevExtras?.periodDescribed ?? existing?.periodDescribed ?? '',
    authorOrCreator: source.creator,
    regionContext: prevExtras?.regionContext ?? existing?.regionContext ?? '',
    subject: prevExtras?.subject ?? existing?.subject ?? '',
    category: source.category,
    folderName: folder.folderName,
    folderPath: folder.folderPath,
    tags: [...source.tags],
    userNotes: source.notes,
    originalContent: prevExtras?.originalContent ?? existing?.originalContent ?? '',
    sourceOriginKind: prevExtras?.sourceOriginKind ?? existing?.sourceOriginKind ?? 'user_import',
    attachmentFileName: source.imageFileName ?? existing?.attachmentFileName,
    attachmentMimeType: source.imageMimeType ?? existing?.attachmentMimeType,
    attachmentSize: source.fileSize ?? existing?.attachmentSize,
    assetId: source.assetId ?? existing?.assetId,
    contentHash: source.contentHash ?? existing?.contentHash,
    copyrightStatus: source.copyrightStatus,
    licenseDetails: prevExtras?.licenseDetails ?? source.rightsNotes,
    attributionText: prevExtras?.attributionText ?? existing?.attributionText ?? '',
    usagePermission: source.usagePermission,
    verificationStatus: prevExtras?.verificationStatus ?? existing?.verificationStatus ?? 'unverified',
    evidenceStrength: prevExtras?.evidenceStrength ?? existing?.evidenceStrength ?? 'insufficient_information',
    relatedRecordIds: prevExtras?.relatedRecordIds
      ? [...prevExtras.relatedRecordIds]
      : existing?.relatedRecordIds
        ? [...existing.relatedRecordIds]
        : [],
    linkedMessyItemIds: [...source.linkedMessyItemIds],
    linkedCanvasIds: [...source.linkedCanvasIds],
    buddyAccess,
    // Q4: preserve original timestamps verbatim
    dateAdded: source.dateAdded,
    updatedAt: source.updatedAt,
    linkedSourceReferenceId: source.id,
    migrationProvenance: provenance,
    migratedExtras: extras,
    // Preserve any existing AI evaluations on an already-existing Research record
    aiEvaluation: existing?.aiEvaluation,
    aiCopyrightAssessment: existing?.aiCopyrightAssessment,
  });

  return sanitizeResearchRecordForRestore(mapped, warnings);
}

function mapResearchToTrackerRecord(params: {
  source: ResearchRecord;
  destinationId: string;
  existing?: SourceReferenceRecord;
  batchId: string;
  migratedAt: number;
  currentMode: WorkspaceMode;
  flattenFolders: boolean;
  warnings: string[];
}): SourceReferenceRecord {
  const { source, destinationId, existing, batchId, migratedAt, currentMode, flattenFolders, warnings } = params;
  const folder = computeFolderFields(source.folderName, source.folderPath, flattenFolders, warnings);
  const extras = buildResearchToTrackerExtras(source, warnings);
  const prevExtras = source.migratedExtras;
  const sourceDigest = computeResearchContentDigest(source);

  const provenance: MigrationProvenance = {
    batchId,
    sourceWorkspace: 'research_library',
    sourceRecordId: source.id,
    direction: 'research_to_tracker',
    migratedAt,
    sourceContentDigest: sourceDigest,
    originalDateAdded: source.dateAdded,
    originalUpdatedAt: source.updatedAt,
    migratedInMode: currentMode,
    unmappedFieldCount: countExtraFields(extras),
    schemaVersion: 1,
  };

  // Q3: NEVER copy aiEvaluation, aiCopyrightAssessment, or buddyAccess.
  const mapped = createBlankReferenceRecord({
    id: destinationId,
    title: source.title,
    sourceUrl: source.sourceUrl,
    creator: source.authorOrCreator,
    publisherOrPlatform: source.sourceName,
    publicationDate: source.publicationDate,
    dateAdded: source.dateAdded,
    updatedAt: source.updatedAt,
    category: source.category,
    referenceType: source.sourceType,
    imageFileName: source.attachmentFileName ?? existing?.imageFileName,
    imageMimeType: source.attachmentMimeType ?? existing?.imageMimeType,
    assetId: source.assetId ?? existing?.assetId,
    contentHash: source.contentHash ?? existing?.contentHash,
    fileSize: source.attachmentSize ?? existing?.fileSize,
    folderName: folder.folderName,
    folderPath: folder.folderPath,
    detachedFromFile: prevExtras?.detachedFromFile ?? existing?.detachedFromFile,
    notes: source.userNotes,
    tags: [...source.tags],
    copyrightStatus: source.copyrightStatus,
    usagePermission: source.usagePermission,
    commercialUse: prevExtras?.commercialUse ?? existing?.commercialUse ?? 'unknown',
    attribution: prevExtras?.attribution ?? existing?.attribution ?? 'unknown',
    rightsNotes: source.licenseDetails,
    linkStatus: prevExtras?.linkStatus ?? existing?.linkStatus ?? 'not_checked',
    linkCheckedAt: prevExtras?.linkCheckedAt ?? existing?.linkCheckedAt,
    linkStatusDetail: prevExtras?.linkStatusDetail ?? existing?.linkStatusDetail,
    linkedResearchRecordId: source.id,
    migrationProvenance: provenance,
    migratedExtras: extras,
    linkedMessyItemIds: [...source.linkedMessyItemIds],
    linkedCanvasIds: [...source.linkedCanvasIds],
  });

  return sanitizeSourceReferenceForRestore(mapped, warnings);
}

// ---------------------------------------------------------------------------
// 1. Plan Workspace Migration (Read-Only Preview)
// ---------------------------------------------------------------------------

export function planWorkspaceMigration(params: {
  direction: MigrationDirection;
  sourceTrackerRecords?: SourceReferenceRecord[];
  sourceResearchRecords?: ResearchRecord[];
  destinationTrackerRecords?: SourceReferenceRecord[];
  destinationResearchRecords?: ResearchRecord[];
  referenceAssets: ReferenceAssetRecord[];
  duplicatePolicy: MigrationDuplicatePolicy;
  flattenFolders?: boolean;
  currentMode: WorkspaceMode;
}): WorkspaceMigrationPlan {
  const {
    direction,
    duplicatePolicy,
    flattenFolders = false,
    currentMode,
    referenceAssets,
  } = params;
  const warnings: string[] = [];
  const assetIds = new Set(referenceAssets.map((a) => a.id));
  const reusedAssets = new Set<string>();
  const items: MigrationPlanItem[] = [];

  let createCount = 0;
  let updateCount = 0;
  let skipCount = 0;
  let excludedAiFieldRecords = 0;

  if (direction === 'tracker_to_research') {
    const sources = (params.sourceTrackerRecords ?? []).filter((r) => !r.isDeleted);
    const idx = buildDestinationIndexesForResearch(params.destinationResearchRecords ?? []);

    for (const src of sources) {
      const folder = computeFolderFields(src.folderName, src.folderPath, flattenFolders);
      const extras = buildTrackerToResearchExtras(src);
      const match = duplicatePolicy === 'keep_both' ? null : findResearchMatchForTracker(src, idx);
      const action: MigrationPlanItem['action'] = !match
        ? 'create'
        : duplicatePolicy === 'update_existing'
          ? 'update'
          : 'skip';

      if (action === 'create') createCount += 1;
      else if (action === 'update') updateCount += 1;
      else skipCount += 1;

      const sharedAssetId = src.assetId && assetIds.has(src.assetId) ? src.assetId : undefined;
      if (sharedAssetId && action !== 'skip') reusedAssets.add(sharedAssetId);

      items.push({
        sourceRecordId: src.id,
        sourceTitle: src.title,
        action,
        matchedDestinationId: match?.destId,
        matchReason: match?.reason,
        folderPath: folder.folderPath,
        folderName: folder.folderName,
        sharedAssetId,
        unmappedFieldCount: countExtraFields(extras),
        excludedFieldNames: [],
      });
    }
  } else {
    const sources = (params.sourceResearchRecords ?? []).filter((r) => !r.isDeleted);
    const idx = buildDestinationIndexesForTracker(params.destinationTrackerRecords ?? []);

    for (const src of sources) {
      const folder = computeFolderFields(src.folderName, src.folderPath, flattenFolders);
      const extras = buildResearchToTrackerExtras(src);
      const excluded = listPresentExcludedAiFields(src);
      if (excluded.length > 0) excludedAiFieldRecords += 1;

      const match = duplicatePolicy === 'keep_both' ? null : findTrackerMatchForResearch(src, idx);
      const action: MigrationPlanItem['action'] = !match
        ? 'create'
        : duplicatePolicy === 'update_existing'
          ? 'update'
          : 'skip';

      if (action === 'create') createCount += 1;
      else if (action === 'update') updateCount += 1;
      else skipCount += 1;

      const sharedAssetId = src.assetId && assetIds.has(src.assetId) ? src.assetId : undefined;
      if (sharedAssetId && action !== 'skip') reusedAssets.add(sharedAssetId);

      items.push({
        sourceRecordId: src.id,
        sourceTitle: src.title,
        action,
        matchedDestinationId: match?.destId,
        matchReason: match?.reason,
        folderPath: folder.folderPath,
        folderName: folder.folderName,
        sharedAssetId,
        unmappedFieldCount: countExtraFields(extras),
        excludedFieldNames: excluded,
      });
    }
  }

  return {
    direction,
    sourceWorkspace:
      direction === 'tracker_to_research' ? 'source_reference_tracker' : 'research_library',
    destinationWorkspace:
      direction === 'tracker_to_research' ? 'research_library' : 'source_reference_tracker',
    duplicatePolicy,
    flattenFolders,
    currentMode,
    fieldMatrix: getMigrationFieldMappingMatrix(direction),
    items,
    summary: {
      totalSource: items.length,
      createCount,
      updateCount,
      skipCount,
      sharedAssetsReused: reusedAssets.size,
      excludedAiFieldRecords,
    },
    warnings,
  };
}

// ---------------------------------------------------------------------------
// 2. Execute Copy-First Workspace Migration (Zero Source Mutation)
// ---------------------------------------------------------------------------

const OVERWRITE_TRACKER_KEYS = [
  'title', 'sourceUrl', 'creator', 'publisherOrPlatform', 'publicationDate',
  'category', 'referenceType', 'imageFileName', 'imageMimeType', 'assetId',
  'contentHash', 'fileSize', 'folderName', 'folderPath', 'detachedFromFile',
  'notes', 'tags', 'copyrightStatus', 'usagePermission', 'commercialUse',
  'attribution', 'rightsNotes', 'linkStatus', 'linkCheckedAt', 'linkStatusDetail',
  'linkedResearchRecordId', 'linkedMessyItemIds', 'linkedCanvasIds',
  'dateAdded', 'updatedAt',
];

const OVERWRITE_RESEARCH_KEYS = [
  'title', 'sourceUrl', 'sourceName', 'sourceType', 'publicationDate',
  'periodDescribed', 'authorOrCreator', 'regionContext', 'subject', 'category',
  'folderName', 'folderPath', 'tags', 'userNotes', 'originalContent',
  'sourceOriginKind', 'attachmentFileName', 'attachmentMimeType', 'attachmentSize',
  'assetId', 'contentHash', 'copyrightStatus', 'licenseDetails', 'attributionText',
  'usagePermission', 'verificationStatus', 'evidenceStrength', 'relatedRecordIds',
  'linkedMessyItemIds', 'linkedCanvasIds', 'linkedSourceReferenceId',
  'dateAdded', 'updatedAt',
];

export function executeWorkspaceMigration(params: {
  plan: WorkspaceMigrationPlan;
  sourceTrackerRecords?: SourceReferenceRecord[];
  sourceResearchRecords?: ResearchRecord[];
  destinationTrackerRecords?: SourceReferenceRecord[];
  destinationResearchRecords?: ResearchRecord[];
  existingBatches: MigrationBatchRecord[];
  now?: number;
}): MigrationExecutionResult {
  const { plan, existingBatches } = params;
  const now = params.now ?? Date.now();
  const batchId = createMigrationBatchId(now);
  const warnings: string[] = [];

  const createdTrackerRecords: SourceReferenceRecord[] = [];
  const updatedTrackerRecords: SourceReferenceRecord[] = [];
  const createdResearchRecords: ResearchRecord[] = [];
  const updatedResearchRecords: ResearchRecord[] = [];
  const batchItems: MigrationBatchItem[] = [];

  let createdCount = 0;
  let updatedCount = 0;
  let skippedCount = 0;
  let failedCount = 0;

  if (plan.direction === 'tracker_to_research') {
    const srcById = new Map((params.sourceTrackerRecords ?? []).map((r) => [r.id, r]));
    const destById = new Map((params.destinationResearchRecords ?? []).map((r) => [r.id, r]));

    plan.items.forEach((planItem, index) => {
      const src = srcById.get(planItem.sourceRecordId);
      if (!src) {
        failedCount += 1;
        batchItems.push({
          sourceRecordId: planItem.sourceRecordId,
          destinationRecordId: '',
          direction: plan.direction,
          action: 'failed',
          errorMessage: 'Source record no longer exists.',
        });
        return;
      }

      if (planItem.action === 'skip') {
        skippedCount += 1;
        batchItems.push({
          sourceRecordId: src.id,
          destinationRecordId: planItem.matchedDestinationId ?? '',
          direction: plan.direction,
          action: 'skipped',
          sourceContentDigest: computeTrackerContentDigest(src),
          sharedAssetId: planItem.sharedAssetId,
        });
        return;
      }

      try {
        const existing =
          planItem.action === 'update' && planItem.matchedDestinationId
            ? destById.get(planItem.matchedDestinationId)
            : undefined;
        const destId =
          existing?.id ?? createMigratedRecordId('res', src.id, batchId, index);

        const nextRec = mapTrackerToResearchRecord({
          source: src,
          destinationId: destId,
          existing,
          batchId,
          migratedAt: now,
          currentMode: plan.currentMode,
          flattenFolders: plan.flattenFolders,
          warnings,
        });

        const destDigest = computeResearchContentDigest(nextRec);
        const sourceDigest = computeTrackerContentDigest(src);

        if (existing) {
          const overwrittenKeys = getOverwrittenKeys(
            existing as unknown as Record<string, unknown>,
            nextRec as unknown as Record<string, unknown>,
            OVERWRITE_RESEARCH_KEYS
          );
          const snapRes = createMigrationOverwriteSnapshot({
            targetRecordId: existing.id,
            targetWorkspace: 'research_library',
            existingRecord: existing as unknown as Record<string, unknown>,
            overwrittenKeys,
            baseUpdatedAt: existing.updatedAt,
            capturedAt: now,
          });
          warnings.push(...snapRes.warnings);

          updatedResearchRecords.push(nextRec);
          updatedCount += 1;
          batchItems.push({
            sourceRecordId: src.id,
            destinationRecordId: nextRec.id,
            direction: plan.direction,
            action: 'updated',
            sourceContentDigest: sourceDigest,
            destinationContentDigestAtMigration: destDigest,
            destinationUpdatedAtAtMigration: nextRec.updatedAt,
            sharedAssetId: planItem.sharedAssetId,
            overwriteSnapshot: snapRes.snapshot,
          });
        } else {
          createdResearchRecords.push(nextRec);
          createdCount += 1;
          batchItems.push({
            sourceRecordId: src.id,
            destinationRecordId: nextRec.id,
            direction: plan.direction,
            action: 'created',
            sourceContentDigest: sourceDigest,
            destinationContentDigestAtMigration: destDigest,
            destinationUpdatedAtAtMigration: nextRec.updatedAt,
            sharedAssetId: planItem.sharedAssetId,
          });
        }
      } catch (err) {
        failedCount += 1;
        batchItems.push({
          sourceRecordId: src.id,
          destinationRecordId: planItem.matchedDestinationId ?? '',
          direction: plan.direction,
          action: 'failed',
          errorMessage: err instanceof Error ? err.message : String(err),
        });
      }
    });
  } else {
    const srcById = new Map((params.sourceResearchRecords ?? []).map((r) => [r.id, r]));
    const destById = new Map((params.destinationTrackerRecords ?? []).map((r) => [r.id, r]));

    plan.items.forEach((planItem, index) => {
      const src = srcById.get(planItem.sourceRecordId);
      if (!src) {
        failedCount += 1;
        batchItems.push({
          sourceRecordId: planItem.sourceRecordId,
          destinationRecordId: '',
          direction: plan.direction,
          action: 'failed',
          errorMessage: 'Source record no longer exists.',
        });
        return;
      }

      if (planItem.action === 'skip') {
        skippedCount += 1;
        batchItems.push({
          sourceRecordId: src.id,
          destinationRecordId: planItem.matchedDestinationId ?? '',
          direction: plan.direction,
          action: 'skipped',
          sourceContentDigest: computeResearchContentDigest(src),
          sharedAssetId: planItem.sharedAssetId,
        });
        return;
      }

      try {
        const existing =
          planItem.action === 'update' && planItem.matchedDestinationId
            ? destById.get(planItem.matchedDestinationId)
            : undefined;
        const destId =
          existing?.id ?? createMigratedRecordId('ref', src.id, batchId, index);

        const nextRec = mapResearchToTrackerRecord({
          source: src,
          destinationId: destId,
          existing,
          batchId,
          migratedAt: now,
          currentMode: plan.currentMode,
          flattenFolders: plan.flattenFolders,
          warnings,
        });

        // Paranoid Q3 assertion before emitting record
        const leaks = hasForbiddenTrackerKeys(nextRec);
        if (leaks.length > 0) {
          throw new Error(`Q3 violation blocked forbidden Tracker fields: ${leaks.join(', ')}`);
        }

        const destDigest = computeTrackerContentDigest(nextRec);
        const sourceDigest = computeResearchContentDigest(src);

        if (existing) {
          const overwrittenKeys = getOverwrittenKeys(
            existing as unknown as Record<string, unknown>,
            nextRec as unknown as Record<string, unknown>,
            OVERWRITE_TRACKER_KEYS
          );
          const snapRes = createMigrationOverwriteSnapshot({
            targetRecordId: existing.id,
            targetWorkspace: 'source_reference_tracker',
            existingRecord: existing as unknown as Record<string, unknown>,
            overwrittenKeys,
            baseUpdatedAt: existing.updatedAt,
            capturedAt: now,
          });
          warnings.push(...snapRes.warnings);

          updatedTrackerRecords.push(nextRec);
          updatedCount += 1;
          batchItems.push({
            sourceRecordId: src.id,
            destinationRecordId: nextRec.id,
            direction: plan.direction,
            action: 'updated',
            sourceContentDigest: sourceDigest,
            destinationContentDigestAtMigration: destDigest,
            destinationUpdatedAtAtMigration: nextRec.updatedAt,
            sharedAssetId: planItem.sharedAssetId,
            overwriteSnapshot: snapRes.snapshot,
          });
        } else {
          createdTrackerRecords.push(nextRec);
          createdCount += 1;
          batchItems.push({
            sourceRecordId: src.id,
            destinationRecordId: nextRec.id,
            direction: plan.direction,
            action: 'created',
            sourceContentDigest: sourceDigest,
            destinationContentDigestAtMigration: destDigest,
            destinationUpdatedAtAtMigration: nextRec.updatedAt,
            sharedAssetId: planItem.sharedAssetId,
          });
        }
      } catch (err) {
        failedCount += 1;
        batchItems.push({
          sourceRecordId: src.id,
          destinationRecordId: planItem.matchedDestinationId ?? '',
          direction: plan.direction,
          action: 'failed',
          errorMessage: err instanceof Error ? err.message : String(err),
        });
      }
    });
  }

  const batch: MigrationBatchRecord = {
    id: batchId,
    direction: plan.direction,
    createdAt: now,
    completedAt: now,
    createdInMode: plan.currentMode,
    status: failedCount > 0 ? 'partial' : 'completed',
    flattenFolders: plan.flattenFolders,
    sourceCount: plan.items.length,
    createdCount,
    updatedCount,
    skippedCount,
    failedCount,
    items: batchItems,
  };

  // Q8: retain ALL prior migration batches indefinitely until user explicitly clears.
  const allBatches = [batch, ...existingBatches];

  return {
    batch,
    allBatches,
    createdTrackerRecords,
    updatedTrackerRecords,
    createdResearchRecords,
    updatedResearchRecords,
    warnings,
  };
}

// ---------------------------------------------------------------------------
// 3. Independent Post-Migration Verification
// ---------------------------------------------------------------------------

export function verifyMigrationResult(params: {
  batch: MigrationBatchRecord;
  sourceTrackerRecords?: SourceReferenceRecord[];
  sourceResearchRecords?: ResearchRecord[];
  destinationTrackerRecords?: SourceReferenceRecord[];
  destinationResearchRecords?: ResearchRecord[];
  referenceAssets: ReferenceAssetRecord[];
}): MigrationVerificationReport {
  const { batch, referenceAssets } = params;
  const assetById = new Map(referenceAssets.map((a) => [a.id, a]));
  const issues: string[] = [];

  let actualCreated = 0;
  let actualUpdated = 0;
  let timestampMismatches = 0;
  let missingAssets = 0;
  let assetHashMismatches = 0;
  let forbiddenAiLeaks = 0;
  let nonFalseBuddyNewRecords = 0;

  if (batch.direction === 'tracker_to_research') {
    const srcById = new Map((params.sourceTrackerRecords ?? []).map((r) => [r.id, r]));
    const destById = new Map((params.destinationResearchRecords ?? []).map((r) => [r.id, r]));

    for (const item of batch.items) {
      if (item.action !== 'created' && item.action !== 'updated') continue;
      const dest = destById.get(item.destinationRecordId);
      if (!dest) {
        issues.push(`Missing destination ResearchRecord "${item.destinationRecordId}" for source "${item.sourceRecordId}".`);
        continue;
      }
      if (item.action === 'created') actualCreated += 1;
      else actualUpdated += 1;

      const src = srcById.get(item.sourceRecordId);
      if (src) {
        if (dest.dateAdded !== src.dateAdded || dest.updatedAt !== src.updatedAt) {
          timestampMismatches += 1;
          issues.push(`Timestamp mismatch on "${dest.id}".`);
        }
        if (src.assetId) {
          const asset = assetById.get(src.assetId);
          if (!asset || dest.assetId !== src.assetId) {
            missingAssets += 1;
            issues.push(`Shared asset "${src.assetId}" missing or unlinked on "${dest.id}".`);
          } else if (src.contentHash && dest.contentHash !== src.contentHash) {
            assetHashMismatches += 1;
            issues.push(`Content hash mismatch for "${dest.id}".`);
          }
        }
      }

      if (item.action === 'created' && !isBuddyAccessAllFalse(dest)) {
        nonFalseBuddyNewRecords += 1;
        issues.push(`Newly created ResearchRecord "${dest.id}" has non-default buddyAccess.`);
      }
    }
  } else {
    const srcById = new Map((params.sourceResearchRecords ?? []).map((r) => [r.id, r]));
    const destById = new Map((params.destinationTrackerRecords ?? []).map((r) => [r.id, r]));

    for (const item of batch.items) {
      if (item.action !== 'created' && item.action !== 'updated') continue;
      const dest = destById.get(item.destinationRecordId);
      if (!dest) {
        issues.push(`Missing destination SourceReferenceRecord "${item.destinationRecordId}" for source "${item.sourceRecordId}".`);
        continue;
      }
      if (item.action === 'created') actualCreated += 1;
      else actualUpdated += 1;

      const src = srcById.get(item.sourceRecordId);
      if (src) {
        if (dest.dateAdded !== src.dateAdded || dest.updatedAt !== src.updatedAt) {
          timestampMismatches += 1;
          issues.push(`Timestamp mismatch on "${dest.id}".`);
        }
        if (src.assetId) {
          const asset = assetById.get(src.assetId);
          if (!asset || dest.assetId !== src.assetId) {
            missingAssets += 1;
            issues.push(`Shared asset "${src.assetId}" missing or unlinked on "${dest.id}".`);
          } else if (src.contentHash && dest.contentHash !== src.contentHash) {
            assetHashMismatches += 1;
            issues.push(`Content hash mismatch for "${dest.id}".`);
          }
        }
      }

      const leaks = hasForbiddenTrackerKeys(dest);
      if (leaks.length > 0) {
        forbiddenAiLeaks += leaks.length;
        issues.push(`Q3 leak detected on Tracker record "${dest.id}": ${leaks.join(', ')}.`);
      }
    }
  }

  const ok =
    actualCreated === batch.createdCount &&
    actualUpdated === batch.updatedCount &&
    timestampMismatches === 0 &&
    missingAssets === 0 &&
    assetHashMismatches === 0 &&
    forbiddenAiLeaks === 0 &&
    nonFalseBuddyNewRecords === 0 &&
    issues.length === 0;

  return {
    ok,
    batchId: batch.id,
    direction: batch.direction,
    expectedCreated: batch.createdCount,
    actualCreated,
    expectedUpdated: batch.updatedCount,
    actualUpdated,
    timestampMismatches,
    missingAssets,
    assetHashMismatches,
    forbiddenAiLeaks,
    nonFalseBuddyNewRecords,
    issues,
  };
}

// ---------------------------------------------------------------------------
// 4. Safe Selective Rollback (Protects Edited & Pre-Existing Records)
// ---------------------------------------------------------------------------

function applyOverwriteSnapshot<T extends Record<string, unknown>>(
  current: T,
  snapshot: NonNullable<MigrationBatchItem['overwriteSnapshot']>
): T {
  const restored: Record<string, unknown> = { ...current };
  const hadKeys = new Set(snapshot.hadOriginalFieldKeys);

  for (const key of Object.keys(snapshot.overwrittenFields)) {
    if (snapshot.targetWorkspace === 'source_reference_tracker' && FORBIDDEN_TRACKER_KEYS.has(key)) {
      continue;
    }
    if (hadKeys.has(key)) {
      const val = snapshot.overwrittenFields[key];
      restored[key] = Array.isArray(val) ? [...val] : val;
    } else {
      delete restored[key];
    }
  }
  return restored as T;
}

export function rollbackMigrationBatch(params: {
  batchId: string;
  existingBatches: MigrationBatchRecord[];
  sourceReferences: SourceReferenceRecord[];
  researchRecords: ResearchRecord[];
  now?: number;
}): MigrationRollbackResult {
  const { batchId, existingBatches, sourceReferences, researchRecords } = params;
  const now = params.now ?? Date.now();
  const warnings: string[] = [];

  const targetBatch = existingBatches.find((b) => b.id === batchId);
  if (!targetBatch) {
    throw new Error(`Migration batch "${batchId}" was not found.`);
  }

  const deletedTrackerIds: string[] = [];
  const deletedResearchIds: string[] = [];
  const restoredTrackerRecords: SourceReferenceRecord[] = [];
  const restoredResearchRecords: ResearchRecord[] = [];
  const protectedIds: string[] = [];
  const skippedIds: string[] = [];
  const touchedAssetIds = new Set<string>();

  const trackerById = new Map(sourceReferences.map((r) => [r.id, r]));
  const researchById = new Map(researchRecords.map((r) => [r.id, r]));

  let eligibleCount = 0;
  let rolledBackCount = 0;

  for (const item of targetBatch.items) {
    if (item.action === 'skipped' || item.action === 'failed') {
      if (item.destinationRecordId) skippedIds.push(item.destinationRecordId);
      continue;
    }

    eligibleCount += 1;

    if (item.direction === 'tracker_to_research') {
      const current = researchById.get(item.destinationRecordId);
      if (!current) {
        skippedIds.push(item.destinationRecordId);
        continue;
      }
      if (current.assetId) touchedAssetIds.add(current.assetId);

      const currentDigest = computeResearchContentDigest(current);
      const isUnedited =
        item.destinationUpdatedAtAtMigration !== undefined &&
        current.updatedAt === item.destinationUpdatedAtAtMigration &&
        (!item.destinationContentDigestAtMigration ||
          currentDigest === item.destinationContentDigestAtMigration);

      if (!isUnedited) {
        protectedIds.push(current.id);
        warnings.push(
          `Protected ResearchRecord "${current.id}" because it was edited after migration.`
        );
        continue;
      }

      if (item.action === 'created') {
        deletedResearchIds.push(current.id);
        rolledBackCount += 1;
      } else {
        const validSnap = validateMigrationOverwriteSnapshot(
          item.overwriteSnapshot,
          warnings,
          `rollback[${batchId}].${current.id}`
        );
        if (!validSnap) {
          protectedIds.push(current.id);
          warnings.push(
            `Protected updated ResearchRecord "${current.id}" because no valid Option B overwrite snapshot was available.`
          );
          continue;
        }
        const restored = sanitizeResearchRecordForRestore(
          applyOverwriteSnapshot(current as unknown as Record<string, unknown>, validSnap) as unknown as ResearchRecord,
          warnings
        );
        restoredResearchRecords.push(restored);
        rolledBackCount += 1;
      }
    } else {
      const current = trackerById.get(item.destinationRecordId);
      if (!current) {
        skippedIds.push(item.destinationRecordId);
        continue;
      }
      if (current.assetId) touchedAssetIds.add(current.assetId);

      const currentDigest = computeTrackerContentDigest(current);
      const isUnedited =
        item.destinationUpdatedAtAtMigration !== undefined &&
        current.updatedAt === item.destinationUpdatedAtAtMigration &&
        (!item.destinationContentDigestAtMigration ||
          currentDigest === item.destinationContentDigestAtMigration);

      if (!isUnedited) {
        protectedIds.push(current.id);
        warnings.push(
          `Protected SourceReferenceRecord "${current.id}" because it was edited after migration.`
        );
        continue;
      }

      if (item.action === 'created') {
        deletedTrackerIds.push(current.id);
        rolledBackCount += 1;
      } else {
        const validSnap = validateMigrationOverwriteSnapshot(
          item.overwriteSnapshot,
          warnings,
          `rollback[${batchId}].${current.id}`
        );
        if (!validSnap) {
          protectedIds.push(current.id);
          warnings.push(
            `Protected updated SourceReferenceRecord "${current.id}" because no valid Option B overwrite snapshot was available.`
          );
          continue;
        }
        const restored = sanitizeSourceReferenceForRestore(
          applyOverwriteSnapshot(current as unknown as Record<string, unknown>, validSnap) as unknown as SourceReferenceRecord,
          warnings
        );
        restoredTrackerRecords.push(restored);
        rolledBackCount += 1;
      }
    }
  }

  // Verify shared asset ownership across ALL remaining active + trashed records
  const orphanSafeAssetIdsToKeep: string[] = [];
  const unreferencedAssetIds: string[] = [];
  const deletedTrackerSet = new Set(deletedTrackerIds);
  const deletedResearchSet = new Set(deletedResearchIds);

  for (const assetId of touchedAssetIds) {
    const remaining = countAssetOwnership(
      assetId,
      sourceReferences,
      researchRecords,
      deletedTrackerSet,
      deletedResearchSet
    );
    if (remaining.totalRefs > 0) {
      orphanSafeAssetIdsToKeep.push(assetId);
    } else {
      unreferencedAssetIds.push(assetId);
    }
  }

  const nextStatus: MigrationBatchRecord['status'] =
    protectedIds.length === 0 && rolledBackCount >= eligibleCount
      ? 'rolled_back'
      : 'partially_rolled_back';

  const updatedBatch: MigrationBatchRecord = {
    ...targetBatch,
    status: nextStatus,
    rolledBackAt: now,
    rollbackItemCount: rolledBackCount,
  };

  const allBatches = existingBatches.map((b) => (b.id === batchId ? updatedBatch : b));

  return {
    batch: updatedBatch,
    allBatches,
    deletedTrackerIds,
    deletedResearchIds,
    restoredTrackerRecords,
    restoredResearchRecords,
    protectedIds,
    skippedIds,
    orphanSafeAssetIdsToKeep,
    unreferencedAssetIds,
    warnings,
  };
}

// ---------------------------------------------------------------------------
// 5. Explicit History Clear (Q8 — NEVER deletes migrated records)
// ---------------------------------------------------------------------------

export function clearMigrationBatchHistory(params: {
  existingBatches: MigrationBatchRecord[];
  confirmed: boolean;
}): { batches: MigrationBatchRecord[]; clearedCount: number } {
  if (!params.confirmed) {
    throw new Error('Explicit user confirmation is required to clear migration history.');
  }
  return {
    batches: [],
    clearedCount: params.existingBatches.length,
  };
}

// ---------------------------------------------------------------------------
// 6. Persisted Storage Verification & Safe Multi-Store Commit Coordinator
// ---------------------------------------------------------------------------

export interface PersistedMigrationState {
  sourceReferences: SourceReferenceRecord[];
  researchRecords: ResearchRecord[];
  referenceAssets: ReferenceAssetRecord[];
  migrationBatches: MigrationBatchRecord[];
}

export interface AtomicMigrationCommitPayload {
  trackerRecords?: SourceReferenceRecord[];
  researchRecords?: ResearchRecord[];
  deletedTrackerIds?: string[];
  deletedResearchIds?: string[];
  migrationBatches: MigrationBatchRecord[];
}

export interface MigrationCommitCoordinatorParams {
  result: MigrationExecutionResult;
  sourceTrackerRecords?: SourceReferenceRecord[];
  sourceResearchRecords?: ResearchRecord[];
  previousTrackerRecords: SourceReferenceRecord[];
  previousResearchRecords: ResearchRecord[];
  referenceAssets: ReferenceAssetRecord[];
  commitAtomic?: (payload: AtomicMigrationCommitPayload) => Promise<void>;
  saveSourceReferencesBatch?: (records: SourceReferenceRecord[]) => Promise<void>;
  deleteSourceReferencesBatch?: (ids: string[]) => Promise<void>;
  saveResearchRecordsBatch?: (records: ResearchRecord[]) => Promise<void>;
  deleteResearchRecordsBatch?: (ids: string[]) => Promise<void>;
  saveMigrationBatches?: (batches: MigrationBatchRecord[]) => Promise<void>;
  readPersistedState?: () => Promise<PersistedMigrationState>;
}

export interface MigrationCommitCoordinatorResult {
  ok: boolean;
  atomicUsed: boolean;
  partialFailure: boolean;
  compensated: boolean;
  persistedBatchFound: boolean;
  verification: MigrationVerificationReport | null;
  errorMessage?: string;
  warnings: string[];
}

/**
 * Commits a migration execution result using a single multi-store transaction
 * when `commitAtomic` is available, or sequential writes with explicit
 * compensating rollback when only per-store callbacks are provided.
 *
 * Always re-reads destination records from `readPersistedState` when provided
 * so verification reflects actual persisted storage rather than in-memory arrays.
 */
export async function commitAndVerifyWorkspaceMigration(
  params: MigrationCommitCoordinatorParams
): Promise<MigrationCommitCoordinatorResult> {
  const { result } = params;
  const warnings: string[] = [];
  const trackerToSave = [
    ...result.createdTrackerRecords,
    ...result.updatedTrackerRecords,
  ];
  const researchToSave = [
    ...result.createdResearchRecords,
    ...result.updatedResearchRecords,
  ];

  let atomicUsed = false;
  let partialFailure = false;
  let compensated = false;
  let wroteTracker = false;
  let wroteResearch = false;

  if (params.commitAtomic) {
    atomicUsed = true;
    try {
      await params.commitAtomic({
        trackerRecords: trackerToSave,
        researchRecords: researchToSave,
        migrationBatches: result.allBatches,
      });
    } catch (err) {
      return {
        ok: false,
        atomicUsed: true,
        partialFailure: false,
        compensated: true,
        persistedBatchFound: false,
        verification: null,
        errorMessage: `Atomic migration transaction aborted; no records or batch history were modified: ${err instanceof Error ? err.message : String(err)}`,
        warnings,
      };
    }
  } else {
    try {
      if (trackerToSave.length > 0) {
        if (!params.saveSourceReferencesBatch) {
          throw new Error('Source & Reference Tracker save handler is missing.');
        }
        await params.saveSourceReferencesBatch(trackerToSave);
        wroteTracker = true;
      }
      if (researchToSave.length > 0) {
        if (!params.saveResearchRecordsBatch) {
          throw new Error('Research Library save handler is missing.');
        }
        await params.saveResearchRecordsBatch(researchToSave);
        wroteResearch = true;
      }
      if (!params.saveMigrationBatches) {
        throw new Error('Migration batch history save handler is missing.');
      }
      await params.saveMigrationBatches(result.allBatches);
    } catch (err) {
      const primaryReason = err instanceof Error ? err.message : String(err);
      const compIssues: string[] = [];

      if (wroteTracker) {
        try {
          const prevById = new Map(params.previousTrackerRecords.map((r) => [r.id, r]));
          const createdIds = result.createdTrackerRecords.map((r) => r.id);
          const restoreUpdated = result.updatedTrackerRecords
            .map((r) => prevById.get(r.id))
            .filter((r): r is SourceReferenceRecord => Boolean(r));
          if (createdIds.length > 0 && params.deleteSourceReferencesBatch) {
            await params.deleteSourceReferencesBatch(createdIds);
          } else if (createdIds.length > 0) {
            compIssues.push('Tracker delete handler unavailable for rollback compensation.');
          }
          if (restoreUpdated.length > 0 && params.saveSourceReferencesBatch) {
            await params.saveSourceReferencesBatch(restoreUpdated);
          }
        } catch (compErr) {
          compIssues.push(
            `Tracker compensation failed: ${compErr instanceof Error ? compErr.message : String(compErr)}`
          );
        }
      }

      if (wroteResearch) {
        try {
          const prevById = new Map(params.previousResearchRecords.map((r) => [r.id, r]));
          const createdIds = result.createdResearchRecords.map((r) => r.id);
          const restoreUpdated = result.updatedResearchRecords
            .map((r) => prevById.get(r.id))
            .filter((r): r is ResearchRecord => Boolean(r));
          if (createdIds.length > 0 && params.deleteResearchRecordsBatch) {
            await params.deleteResearchRecordsBatch(createdIds);
          } else if (createdIds.length > 0) {
            compIssues.push('Research delete handler unavailable for rollback compensation.');
          }
          if (restoreUpdated.length > 0 && params.saveResearchRecordsBatch) {
            await params.saveResearchRecordsBatch(restoreUpdated);
          }
        } catch (compErr) {
          compIssues.push(
            `Research compensation failed: ${compErr instanceof Error ? compErr.message : String(compErr)}`
          );
        }
      }

      const wroteAny = wroteTracker || wroteResearch;
      compensated = wroteAny && compIssues.length === 0;
      partialFailure = wroteAny && compIssues.length > 0;

      const summaryMsg = !wroteAny
        ? `Migration write failed before any destination records were saved: ${primaryReason}`
        : compensated
          ? `Migration failed after destination write and was compensated back to prior state: ${primaryReason}`
          : `Partial migration failure: destination records may exist without batch "${result.batch.id}" in history. Primary error: ${primaryReason}. Compensation issues: ${compIssues.join('; ')}`;

      if (partialFailure) {
        warnings.push(
          `Affected batch ID: ${result.batch.id} (created tracker=${result.createdTrackerRecords.length}, updated tracker=${result.updatedTrackerRecords.length}, created research=${result.createdResearchRecords.length}, updated research=${result.updatedResearchRecords.length}).`
        );
      }

      return {
        ok: false,
        atomicUsed: false,
        partialFailure,
        compensated,
        persistedBatchFound: false,
        verification: null,
        errorMessage: summaryMsg,
        warnings,
      };
    }
  }

  // Independent verification against ACTUAL persisted storage
  if (!params.readPersistedState) {
    warnings.push(
      'Persisted storage reader was not provided; post-write verification against IndexedDB was skipped.'
    );
    return {
      ok: false,
      atomicUsed,
      partialFailure: false,
      compensated: false,
      persistedBatchFound: false,
      verification: null,
      errorMessage:
        'Migration writes completed, but persisted storage could not be re-read to verify committed records.',
      warnings,
    };
  }

  let persisted: PersistedMigrationState;
  try {
    persisted = await params.readPersistedState();
  } catch (err) {
    return {
      ok: false,
      atomicUsed,
      partialFailure: true,
      compensated: false,
      persistedBatchFound: false,
      verification: null,
      errorMessage: `Writes completed, but verification read from storage failed: ${err instanceof Error ? err.message : String(err)}`,
      warnings,
    };
  }

  const report = verifyMigrationResult({
    batch: result.batch,
    sourceTrackerRecords: params.sourceTrackerRecords,
    sourceResearchRecords: params.sourceResearchRecords,
    destinationTrackerRecords: persisted.sourceReferences,
    destinationResearchRecords: persisted.researchRecords,
    referenceAssets:
      persisted.referenceAssets.length > 0
        ? persisted.referenceAssets
        : params.referenceAssets,
  });

  const persistedBatch = persisted.migrationBatches.find(
    (b) => b.id === result.batch.id
  );
  const persistedBatchFound = Boolean(
    persistedBatch && persistedBatch.items.length === result.batch.items.length
  );
  if (!persistedBatch) {
    report.issues.push(
      `Migration batch "${result.batch.id}" was not found in persisted migration history.`
    );
    report.ok = false;
  } else if (persistedBatch.items.length !== result.batch.items.length) {
    report.issues.push(
      `Migration batch "${result.batch.id}" item count mismatch in persisted history (expected ${result.batch.items.length}, found ${persistedBatch.items.length}).`
    );
    report.ok = false;
  }

  return {
    ok: report.ok,
    atomicUsed,
    partialFailure: !report.ok,
    compensated: false,
    persistedBatchFound,
    verification: report,
    errorMessage: report.ok ? undefined : report.issues[0],
    warnings,
  };
}

/**
 * Pure guard determining whether WorkspaceMigrationModal should reset all
 * operation-specific state when `open` transitions from closed to open.
 * Never resets while an operation (`busy` or `trashBusy`) is still running.
 */
export function shouldResetMigrationModalState(params: {
  wasOpen: boolean;
  isOpen: boolean;
  busy: boolean;
  trashBusy: boolean;
}): boolean {
  if (!params.isOpen || params.wasOpen) return false;
  if (params.busy || params.trashBusy) return false;
  return true;
}

// Helper exported for tests / UI labels
export const MIGRATION_ACTION_LABELS: Record<MigrationBatchAction, string> = {
  created: 'Created',
  updated: 'Updated',
  skipped: 'Skipped',
  failed: 'Failed',
};
