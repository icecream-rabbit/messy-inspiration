import {
  MigrationBatchAction,
  MigrationBatchItem,
  MigrationBatchRecord,
  MigrationBatchStatus,
  MigrationDirection,
  MigrationExtraPrimitive,
  MigrationOverwriteFieldMap,
  MigrationOverwriteSnapshot,
  MigrationProvenance,
  MigrationSourceWorkspace,
  ResearchBuddyAccess,
  ResearchMigratedExtras,
  ResearchRecord,
  SourceReferenceMigratedExtras,
  SourceReferenceRecord,
  WorkspaceMode,
} from '../types/models';
import {
  createDefaultResearchBuddyAccess,
  VALID_ATTRIBUTION,
  VALID_COMMERCIAL,
  VALID_LINK_STATUS,
  VALID_EVIDENCE_STRENGTH,
  VALID_RESEARCH_ORIGIN,
  VALID_VERIFICATION_STATUS,
} from '../utils/referenceUtils';

// ---------------------------------------------------------------------------
// Constants & Security Whitelists
// ---------------------------------------------------------------------------

export const MIGRATION_BATCHES_META_KEY = 'migration_batches' as const;

export const MIGRATION_METADATA_LIMITS = {
  maxIdLength: 256,
  maxShortStringLength: 1024,
  maxLongStringLength: 50_000,
  maxArrayLength: 500,
  maxFolderDepth: 12,
  maxFolderSegmentLength: 256,
  maxExtraFields: 100,
  maxExtraFieldKeyLength: 128,
  maxOverwriteSnapshotBytes: 64 * 1024, // 64 KB per Option B snapshot
  maxBatchItems: 10_000,
} as const;

const DANGEROUS_KEYS: ReadonlySet<string> = new Set([
  '__proto__',
  'constructor',
  'prototype',
]);

/**
 * Keys strictly forbidden from entering Source & Reference Tracker
 * (Q3 overrides Q2 for all AI-generated fields and permission objects).
 */
export const FORBIDDEN_TRACKER_KEYS: ReadonlySet<string> = new Set([
  'aiEvaluation',
  'aiCopyrightAssessment',
  'buddyAccess',
  'buddyOverrides',
  'buddyPermissions',
  '__proto__',
  'constructor',
  'prototype',
]);

/**
 * Binary / blob keys forbidden inside compact Option B overwrite snapshots.
 */
const FORBIDDEN_SNAPSHOT_KEYS: ReadonlySet<string> = new Set([
  'blob',
  'imageBlob',
  'attachmentBlob',
  'thumbnailBlob',
  'base64',
  'dataUrl',
  '__proto__',
  'constructor',
  'prototype',
]);

const VALID_MIGRATION_DIRECTIONS = new Set<MigrationDirection>([
  'tracker_to_research',
  'research_to_tracker',
]);

const VALID_MIGRATION_WORKSPACES = new Set<MigrationSourceWorkspace>([
  'source_reference_tracker',
  'research_library',
]);

const VALID_WORKSPACE_MODES = new Set<WorkspaceMode>(['anti_ai', 'ai']);

const VALID_BATCH_ACTIONS = new Set<MigrationBatchAction>([
  'created',
  'updated',
  'skipped',
  'failed',
]);

const VALID_BATCH_STATUSES = new Set<MigrationBatchStatus>([
  'completed',
  'partial',
  'rolled_back',
  'partially_rolled_back',
]);

const PROVENANCE_ALLOWED_KEYS = new Set([
  'batchId',
  'sourceWorkspace',
  'sourceRecordId',
  'direction',
  'migratedAt',
  'sourceContentDigest',
  'originalDateAdded',
  'originalUpdatedAt',
  'migratedInMode',
  'unmappedFieldCount',
  'schemaVersion',
]);

const TRACKER_EXTRAS_ALLOWED_KEYS = new Set([
  'periodDescribed',
  'regionContext',
  'subject',
  'originalContent',
  'licenseDetails',
  'attributionText',
  'verificationStatus',
  'evidenceStrength',
  'sourceOriginKind',
  'relatedRecordIds',
  'extraFields',
]);

const RESEARCH_EXTRAS_ALLOWED_KEYS = new Set([
  'commercialUse',
  'attribution',
  'linkStatus',
  'linkCheckedAt',
  'linkStatusDetail',
  'detachedFromFile',
  'extraFields',
]);

const OVERWRITE_SNAPSHOT_ALLOWED_KEYS = new Set([
  'snapshotVersion',
  'targetRecordId',
  'targetWorkspace',
  'capturedAt',
  'baseUpdatedAt',
  'baseContentDigest',
  'overwrittenFields',
  'hadOriginalFieldKeys',
  'byteSize',
]);

const BATCH_ITEM_ALLOWED_KEYS = new Set([
  'sourceRecordId',
  'destinationRecordId',
  'direction',
  'action',
  'sourceContentDigest',
  'destinationContentDigestAtMigration',
  'destinationUpdatedAtAtMigration',
  'sharedAssetId',
  'errorMessage',
  'overwriteSnapshot',
]);

const BATCH_RECORD_ALLOWED_KEYS = new Set([
  'id',
  'direction',
  'createdAt',
  'completedAt',
  'createdInMode',
  'status',
  'flattenFolders',
  'sourceCount',
  'createdCount',
  'updatedCount',
  'skippedCount',
  'failedCount',
  'items',
  'rolledBackAt',
  'rollbackItemCount',
]);

const BUDDY_ACCESS_BOOL_KEYS: ReadonlyArray<
  Exclude<keyof ResearchBuddyAccess, 'buddyOverrides'>
> = [
  'allowRecord',
  'allowDocuments',
  'allowImages',
  'allowNotes',
  'allowAiEvaluations',
];

// ---------------------------------------------------------------------------
// Primitive Defensive Validators
// ---------------------------------------------------------------------------

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  if (typeof Blob !== 'undefined' && value instanceof Blob) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function hasOwn(obj: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function safeString(
  value: unknown,
  maxLength: number
): string | undefined {
  if (typeof value !== 'string') return undefined;
  if (value.includes('\0')) return undefined;
  if (value.length > maxLength) return value.slice(0, maxLength);
  return value;
}

function safeNonEmptyId(value: unknown): string | undefined {
  const str = safeString(value, MIGRATION_METADATA_LIMITS.maxIdLength);
  if (!str) return undefined;
  const trimmed = str.trim();
  if (!trimmed || DANGEROUS_KEYS.has(trimmed)) return undefined;
  return trimmed;
}

function safeTimestamp(value: unknown): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    return undefined;
  }
  return value;
}

function safeNonNegativeInt(value: unknown): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    return undefined;
  }
  return Math.floor(value);
}

function safeStringArray(
  value: unknown,
  maxItems: number = MIGRATION_METADATA_LIMITS.maxArrayLength,
  maxItemLength: number = MIGRATION_METADATA_LIMITS.maxShortStringLength
): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const out: string[] = [];
  const cap = Math.min(value.length, maxItems);
  for (let i = 0; i < cap; i++) {
    const s = safeString(value[i], maxItemLength);
    if (s !== undefined) out.push(s);
  }
  return out;
}

function utf8ByteLength(text: string): number {
  return new TextEncoder().encode(text).byteLength;
}

/**
 * Validates and normalizes `folderPath` segments (Q6).
 * Rejects traversal segments, backslashes, null bytes, control chars, and
 * enforces maxFolderDepth.
 */
export function sanitizeFolderPath(
  value: unknown,
  warnings?: string[],
  context = 'folderPath'
): string[] | undefined {
  if (value === undefined || value === null) return undefined;
  if (!Array.isArray(value)) {
    warnings?.push(`Ignored invalid ${context} (expected string array).`);
    return undefined;
  }
  if (value.length > MIGRATION_METADATA_LIMITS.maxFolderDepth) {
    warnings?.push(
      `Ignored ${context} exceeding maximum folder depth (${MIGRATION_METADATA_LIMITS.maxFolderDepth}).`
    );
    return undefined;
  }

  const clean: string[] = [];
  for (const entry of value) {
    if (typeof entry !== 'string') {
      warnings?.push(`Dropped non-string segment in ${context}.`);
      return undefined;
    }
    const trimmed = entry.trim();
    if (!trimmed) continue;
    if (
      trimmed.includes('\0') ||
      // eslint-disable-next-line no-control-regex
      /[\x01-\x1f\x7f]/.test(trimmed) ||
      trimmed.includes('\\') ||
      trimmed.includes('/') ||
      trimmed === '..' ||
      trimmed === '.' ||
      /^[a-zA-Z]:/.test(trimmed)
    ) {
      warnings?.push(`Rejected unsafe segment "${trimmed.slice(0, 64)}" in ${context}.`);
      return undefined;
    }
    clean.push(
      trimmed.length > MIGRATION_METADATA_LIMITS.maxFolderSegmentLength
        ? trimmed.slice(0, MIGRATION_METADATA_LIMITS.maxFolderSegmentLength)
        : trimmed
    );
  }

  return clean.length > 0 ? clean : undefined;
}

function sanitizeExtraFieldsMap(
  raw: unknown,
  forbiddenKeys: ReadonlySet<string>,
  warnings: string[] | undefined,
  context: string
): Record<string, MigrationExtraPrimitive> | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (!isPlainObject(raw)) {
    warnings?.push(`Ignored invalid ${context}.extraFields (expected plain object).`);
    return undefined;
  }

  const out: Record<string, MigrationExtraPrimitive> = {};
  let count = 0;

  for (const key of Object.keys(raw)) {
    if (DANGEROUS_KEYS.has(key)) {
      warnings?.push(`Blocked dangerous key "${key}" in ${context}.extraFields.`);
      continue;
    }
    if (forbiddenKeys.has(key)) {
      warnings?.push(`Excluded forbidden key "${key}" from ${context}.extraFields.`);
      continue;
    }
    if (key.length === 0 || key.length > MIGRATION_METADATA_LIMITS.maxExtraFieldKeyLength) {
      warnings?.push(`Skipped out-of-range key in ${context}.extraFields.`);
      continue;
    }
    if (count >= MIGRATION_METADATA_LIMITS.maxExtraFields) {
      warnings?.push(`Truncated ${context}.extraFields to ${MIGRATION_METADATA_LIMITS.maxExtraFields} entries.`);
      break;
    }

    const val = raw[key];
    if (typeof val === 'string') {
      const s = safeString(val, MIGRATION_METADATA_LIMITS.maxLongStringLength);
      if (s !== undefined) {
        out[key] = s;
        count += 1;
      }
    } else if (typeof val === 'number' && Number.isFinite(val)) {
      out[key] = val;
      count += 1;
    } else if (typeof val === 'boolean') {
      out[key] = val;
      count += 1;
    } else if (Array.isArray(val)) {
      const arr = safeStringArray(val, MIGRATION_METADATA_LIMITS.maxArrayLength, MIGRATION_METADATA_LIMITS.maxShortStringLength);
      if (arr !== undefined) {
        out[key] = arr;
        count += 1;
      }
    } else {
      warnings?.push(`Skipped unsupported value type for "${key}" in ${context}.extraFields.`);
    }
  }

  return count > 0 ? out : undefined;
}

// ---------------------------------------------------------------------------
// Deterministic Pure-TS SHA-256 Content Digest
// ---------------------------------------------------------------------------

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function rotr(value: number, bits: number): number {
  return (value >>> bits) | (value << (32 - bits));
}

function sha256Hex(message: string): string {
  const bytes = new TextEncoder().encode(message);
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;

  const view = new DataView(padded.buffer);
  const highBits = Math.floor(bitLen / 0x100000000);
  const lowBits = bitLen >>> 0;
  view.setUint32(paddedLen - 8, highBits, false);
  view.setUint32(paddedLen - 4, lowBits, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((n) => n.toString(16).padStart(8, '0'))
    .join('');
}

function canonicalizeForDigest(value: unknown, seen = new WeakSet<object>()): unknown {
  if (value === null || value === undefined) return null;
  if (typeof value === 'boolean' || typeof value === 'string') return value;
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof Blob !== 'undefined' && value instanceof Blob) {
    return { __blobSize: value.size, __blobType: value.type };
  }
  if (typeof value !== 'object') return String(value);

  if (seen.has(value as object)) return '[Circular]';
  seen.add(value as object);

  if (Array.isArray(value)) {
    return value.map((item) => canonicalizeForDigest(item, seen));
  }

  const sorted: Record<string, unknown> = {};
  const keys = Object.keys(value as Record<string, unknown>)
    .filter((k) => !DANGEROUS_KEYS.has(k))
    .sort();
  for (const k of keys) {
    const v = (value as Record<string, unknown>)[k];
    if (v === undefined || typeof v === 'function') continue;
    sorted[k] = canonicalizeForDigest(v, seen);
  }
  return sorted;
}

/**
 * Generates a deterministic SHA-256 hex digest for any structured record or
 * field subset. Synchronous and identical across browser and Node runtimes.
 */
export function computeDeterministicDigest(input: unknown): string {
  const canonical = JSON.stringify(canonicalizeForDigest(input));
  return sha256Hex(canonical);
}

// ---------------------------------------------------------------------------
// Strict Whitelist Validators (Provenance & Migrated Extras)
// ---------------------------------------------------------------------------

export function validateMigrationProvenance(
  raw: unknown,
  warnings?: string[],
  context = 'migrationProvenance'
): MigrationProvenance | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (!isPlainObject(raw)) {
    warnings?.push(`Rejected invalid ${context} (expected plain object).`);
    return undefined;
  }

  for (const key of Object.keys(raw)) {
    if (DANGEROUS_KEYS.has(key)) {
      warnings?.push(`Blocked dangerous key "${key}" in ${context}.`);
    } else if (!PROVENANCE_ALLOWED_KEYS.has(key)) {
      warnings?.push(`Ignored unknown key "${key}" in ${context}.`);
    }
  }

  const batchId = safeNonEmptyId(raw.batchId);
  const sourceRecordId = safeNonEmptyId(raw.sourceRecordId);
  const sourceWorkspace = raw.sourceWorkspace as MigrationSourceWorkspace;
  const direction = raw.direction as MigrationDirection;
  const migratedAt = safeTimestamp(raw.migratedAt);

  if (
    !batchId ||
    !sourceRecordId ||
    !VALID_MIGRATION_WORKSPACES.has(sourceWorkspace) ||
    !VALID_MIGRATION_DIRECTIONS.has(direction) ||
    migratedAt === undefined
  ) {
    warnings?.push(`Rejected incomplete or invalid ${context}.`);
    return undefined;
  }

  const out: MigrationProvenance = {
    batchId,
    sourceWorkspace,
    sourceRecordId,
    direction,
    migratedAt,
  };

  if (hasOwn(raw, 'sourceContentDigest')) {
    const digest = safeString(raw.sourceContentDigest, 128);
    if (digest && /^[a-f0-9]{16,128}$/i.test(digest)) {
      out.sourceContentDigest = digest.toLowerCase();
    } else if (raw.sourceContentDigest !== undefined) {
      warnings?.push(`Ignored invalid sourceContentDigest in ${context}.`);
    }
  }

  const origAdded = safeTimestamp(raw.originalDateAdded);
  if (origAdded !== undefined) out.originalDateAdded = origAdded;

  const origUpdated = safeTimestamp(raw.originalUpdatedAt);
  if (origUpdated !== undefined) out.originalUpdatedAt = origUpdated;

  if (
    typeof raw.migratedInMode === 'string' &&
    VALID_WORKSPACE_MODES.has(raw.migratedInMode as WorkspaceMode)
  ) {
    out.migratedInMode = raw.migratedInMode as WorkspaceMode;
  }

  const unmappedCount = safeNonNegativeInt(raw.unmappedFieldCount);
  if (unmappedCount !== undefined) out.unmappedFieldCount = unmappedCount;

  const schemaVersion = safeNonNegativeInt(raw.schemaVersion);
  if (schemaVersion !== undefined && schemaVersion >= 1) {
    out.schemaVersion = schemaVersion;
  }

  return out;
}

/**
 * Strictly validates `SourceReferenceMigratedExtras` (Q2 + Q3).
 * Hard-strips `aiEvaluation`, `aiCopyrightAssessment`, `buddyAccess`,
 * `buddyOverrides`, and `buddyPermissions` at top level AND inside `extraFields`.
 */
export function validateSourceReferenceMigratedExtras(
  raw: unknown,
  warnings?: string[],
  context = 'sourceReference.migratedExtras'
): SourceReferenceMigratedExtras | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (!isPlainObject(raw)) {
    warnings?.push(`Rejected invalid ${context} (expected plain object).`);
    return undefined;
  }

  for (const key of Object.keys(raw)) {
    if (FORBIDDEN_TRACKER_KEYS.has(key)) {
      warnings?.push(`Strictly excluded forbidden key "${key}" from ${context} (Q3).`);
    } else if (!TRACKER_EXTRAS_ALLOWED_KEYS.has(key)) {
      warnings?.push(`Ignored unknown key "${key}" in ${context}.`);
    }
  }

  const out: SourceReferenceMigratedExtras = {};
  let hasAny = false;

  const shortStrFields: Array<
    'periodDescribed' | 'regionContext' | 'subject' | 'licenseDetails' | 'attributionText'
  > = [
    'periodDescribed',
    'regionContext',
    'subject',
    'licenseDetails',
    'attributionText',
  ];

  for (const key of shortStrFields) {
    const s = safeString(raw[key], MIGRATION_METADATA_LIMITS.maxShortStringLength);
    if (s !== undefined && s.length > 0) {
      out[key] = s;
      hasAny = true;
    }
  }

  const origContent = safeString(
    raw.originalContent,
    MIGRATION_METADATA_LIMITS.maxLongStringLength
  );
  if (origContent !== undefined && origContent.length > 0) {
    out.originalContent = origContent;
    hasAny = true;
  }

  if (raw.verificationStatus !== undefined) {
    if (
      typeof raw.verificationStatus === 'string' &&
      VALID_VERIFICATION_STATUS.has(raw.verificationStatus as never)
    ) {
      out.verificationStatus = raw.verificationStatus as SourceReferenceMigratedExtras['verificationStatus'];
      hasAny = true;
    } else {
      warnings?.push(`Ignored invalid verificationStatus in ${context}.`);
    }
  }

  if (raw.evidenceStrength !== undefined) {
    if (
      typeof raw.evidenceStrength === 'string' &&
      VALID_EVIDENCE_STRENGTH.has(raw.evidenceStrength as never)
    ) {
      out.evidenceStrength = raw.evidenceStrength as SourceReferenceMigratedExtras['evidenceStrength'];
      hasAny = true;
    } else {
      warnings?.push(`Ignored invalid evidenceStrength in ${context}.`);
    }
  }

  if (raw.sourceOriginKind !== undefined) {
    if (
      typeof raw.sourceOriginKind === 'string' &&
      VALID_RESEARCH_ORIGIN.has(raw.sourceOriginKind as never)
    ) {
      out.sourceOriginKind = raw.sourceOriginKind as SourceReferenceMigratedExtras['sourceOriginKind'];
      hasAny = true;
    } else {
      warnings?.push(`Ignored invalid sourceOriginKind in ${context}.`);
    }
  }

  if (raw.relatedRecordIds !== undefined) {
    const ids = safeStringArray(
      raw.relatedRecordIds,
      MIGRATION_METADATA_LIMITS.maxArrayLength,
      MIGRATION_METADATA_LIMITS.maxIdLength
    );
    if (ids && ids.length > 0) {
      out.relatedRecordIds = ids;
      hasAny = true;
    }
  }

  const extraFields = sanitizeExtraFieldsMap(
    raw.extraFields,
    FORBIDDEN_TRACKER_KEYS,
    warnings,
    context
  );
  if (extraFields) {
    out.extraFields = extraFields;
    hasAny = true;
  }

  return hasAny ? out : undefined;
}

/**
 * Strictly validates `ResearchMigratedExtras` (Q2).
 */
export function validateResearchMigratedExtras(
  raw: unknown,
  warnings?: string[],
  context = 'researchRecord.migratedExtras'
): ResearchMigratedExtras | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (!isPlainObject(raw)) {
    warnings?.push(`Rejected invalid ${context} (expected plain object).`);
    return undefined;
  }

  for (const key of Object.keys(raw)) {
    if (DANGEROUS_KEYS.has(key) || FORBIDDEN_TRACKER_KEYS.has(key)) {
      warnings?.push(`Excluded forbidden key "${key}" from ${context}.`);
    } else if (!RESEARCH_EXTRAS_ALLOWED_KEYS.has(key)) {
      warnings?.push(`Ignored unknown key "${key}" in ${context}.`);
    }
  }

  const out: ResearchMigratedExtras = {};
  let hasAny = false;

  if (raw.commercialUse !== undefined) {
    if (
      typeof raw.commercialUse === 'string' &&
      VALID_COMMERCIAL.has(raw.commercialUse as never)
    ) {
      out.commercialUse = raw.commercialUse as ResearchMigratedExtras['commercialUse'];
      hasAny = true;
    } else {
      warnings?.push(`Ignored invalid commercialUse in ${context}.`);
    }
  }

  if (raw.attribution !== undefined) {
    if (
      typeof raw.attribution === 'string' &&
      VALID_ATTRIBUTION.has(raw.attribution as never)
    ) {
      out.attribution = raw.attribution as ResearchMigratedExtras['attribution'];
      hasAny = true;
    } else {
      warnings?.push(`Ignored invalid attribution in ${context}.`);
    }
  }

  if (raw.linkStatus !== undefined) {
    if (
      typeof raw.linkStatus === 'string' &&
      VALID_LINK_STATUS.has(raw.linkStatus as never)
    ) {
      out.linkStatus = raw.linkStatus as ResearchMigratedExtras['linkStatus'];
      hasAny = true;
    } else {
      warnings?.push(`Ignored invalid linkStatus in ${context}.`);
    }
  }

  const linkCheckedAt = safeTimestamp(raw.linkCheckedAt);
  if (linkCheckedAt !== undefined) {
    out.linkCheckedAt = linkCheckedAt;
    hasAny = true;
  }

  const detail = safeString(raw.linkStatusDetail, MIGRATION_METADATA_LIMITS.maxShortStringLength);
  if (detail !== undefined && detail.length > 0) {
    out.linkStatusDetail = detail;
    hasAny = true;
  }

  if (typeof raw.detachedFromFile === 'boolean') {
    out.detachedFromFile = raw.detachedFromFile;
    hasAny = true;
  }

  const extraFields = sanitizeExtraFieldsMap(
    raw.extraFields,
    FORBIDDEN_TRACKER_KEYS,
    warnings,
    context
  );
  if (extraFields) {
    out.extraFields = extraFields;
    hasAny = true;
  }

  return hasAny ? out : undefined;
}

// ---------------------------------------------------------------------------
// Rollback Option B Compact Overwrite Snapshot Helpers & Validators
// ---------------------------------------------------------------------------

function normalizeSnapshotValue(
  key: string,
  value: unknown,
  targetWorkspace: MigrationSourceWorkspace,
  warnings?: string[]
): { ok: true; value: string | number | boolean | string[] | null } | { ok: false } {
  if (FORBIDDEN_SNAPSHOT_KEYS.has(key)) {
    warnings?.push(`Excluded forbidden blob/dangerous key "${key}" from overwriteSnapshot.`);
    return { ok: false };
  }
  if (targetWorkspace === 'source_reference_tracker' && FORBIDDEN_TRACKER_KEYS.has(key)) {
    warnings?.push(`Excluded forbidden AI/permission key "${key}" from Tracker overwriteSnapshot (Q3).`);
    return { ok: false };
  }
  if (value === null || value === undefined) {
    return { ok: true, value: null };
  }
  if (typeof Blob !== 'undefined' && value instanceof Blob) {
    warnings?.push(`Excluded Blob payload for "${key}" from overwriteSnapshot (Option B forbids duplicating blobs).`);
    return { ok: false };
  }
  if (typeof value === 'string') {
    if (value.includes('\0')) {
      warnings?.push(`Excluded string containing null byte for "${key}" in overwriteSnapshot.`);
      return { ok: false };
    }
    if (value.length > MIGRATION_METADATA_LIMITS.maxLongStringLength) {
      warnings?.push(
        `Excluded oversized string for "${key}" (${value.length} chars > ${MIGRATION_METADATA_LIMITS.maxLongStringLength}) from overwriteSnapshot.`
      );
      return { ok: false };
    }
    return { ok: true, value };
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return { ok: true, value };
  }
  if (typeof value === 'boolean') {
    return { ok: true, value };
  }
  if (Array.isArray(value)) {
    const arr = safeStringArray(
      value,
      MIGRATION_METADATA_LIMITS.maxArrayLength,
      MIGRATION_METADATA_LIMITS.maxShortStringLength
    );
    if (!arr) return { ok: false };
    return { ok: true, value: arr };
  }
  warnings?.push(`Skipped unsupported non-compact value for "${key}" in overwriteSnapshot.`);
  return { ok: false };
}

/**
 * Builds a compact Option B overwrite snapshot storing ONLY the fields that
 * were actually overwritten on a pre-existing destination record (no Blobs).
 * Returns `undefined` if there are no compact overwritten fields or if the
 * payload exceeds `maxOverwriteSnapshotBytes`.
 */
export function createMigrationOverwriteSnapshot(params: {
  targetRecordId: string;
  targetWorkspace: MigrationSourceWorkspace;
  existingRecord: Record<string, unknown>;
  overwrittenKeys: string[];
  baseUpdatedAt: number;
  capturedAt?: number;
  maxBytes?: number;
}): { snapshot?: MigrationOverwriteSnapshot; warnings: string[] } {
  const warnings: string[] = [];
  const maxBytes = params.maxBytes ?? MIGRATION_METADATA_LIMITS.maxOverwriteSnapshotBytes;
  const targetRecordId = safeNonEmptyId(params.targetRecordId);
  if (!targetRecordId || !VALID_MIGRATION_WORKSPACES.has(params.targetWorkspace)) {
    return { warnings: ['Invalid target identity for overwrite snapshot.'] };
  }

  const overwrittenFields: MigrationOverwriteFieldMap = {};
  const hadOriginalFieldKeys: string[] = [];
  const seenKeys = new Set<string>();

  for (const rawKey of params.overwrittenKeys) {
    if (seenKeys.has(rawKey)) continue;
    seenKeys.add(rawKey);
    if (FORBIDDEN_SNAPSHOT_KEYS.has(rawKey)) {
      warnings.push(`Excluded forbidden key "${rawKey}" from overwrite snapshot.`);
      continue;
    }
    if (
      params.targetWorkspace === 'source_reference_tracker' &&
      FORBIDDEN_TRACKER_KEYS.has(rawKey)
    ) {
      warnings.push(`Excluded forbidden key "${rawKey}" from Tracker overwrite snapshot (Q3).`);
      continue;
    }
    const existed =
      hasOwn(params.existingRecord, rawKey) && params.existingRecord[rawKey] !== undefined;
    const normalized = normalizeSnapshotValue(
      rawKey,
      existed ? params.existingRecord[rawKey] : null,
      params.targetWorkspace,
      warnings
    );
    if (!normalized.ok) continue;
    overwrittenFields[rawKey] = normalized.value;
    if (existed) hadOriginalFieldKeys.push(rawKey);
  }

  const keys = Object.keys(overwrittenFields);
  if (keys.length === 0) {
    return { warnings };
  }

  const serialized = JSON.stringify(overwrittenFields);
  const byteSize = utf8ByteLength(serialized);
  if (byteSize > maxBytes) {
    warnings.push(
      `Overwrite snapshot for "${targetRecordId}" (${byteSize} bytes) exceeds limit (${maxBytes} bytes).`
    );
    return { warnings };
  }

  return {
    snapshot: {
      snapshotVersion: 1,
      targetRecordId,
      targetWorkspace: params.targetWorkspace,
      capturedAt: safeTimestamp(params.capturedAt) ?? Date.now(),
      baseUpdatedAt: safeTimestamp(params.baseUpdatedAt) ?? 0,
      baseContentDigest: computeDeterministicDigest(overwrittenFields),
      overwrittenFields,
      hadOriginalFieldKeys: hadOriginalFieldKeys.sort(),
      byteSize,
    },
    warnings,
  };
}

export function validateMigrationOverwriteSnapshot(
  raw: unknown,
  warnings?: string[],
  context = 'overwriteSnapshot'
): MigrationOverwriteSnapshot | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (!isPlainObject(raw)) {
    warnings?.push(`Rejected invalid ${context} (expected plain object).`);
    return undefined;
  }

  for (const key of Object.keys(raw)) {
    if (DANGEROUS_KEYS.has(key)) {
      warnings?.push(`Blocked dangerous key "${key}" in ${context}.`);
    } else if (!OVERWRITE_SNAPSHOT_ALLOWED_KEYS.has(key)) {
      warnings?.push(`Ignored unknown key "${key}" in ${context}.`);
    }
  }

  if (raw.snapshotVersion !== 1) {
    warnings?.push(`Rejected unsupported snapshotVersion in ${context}.`);
    return undefined;
  }

  const targetRecordId = safeNonEmptyId(raw.targetRecordId);
  const targetWorkspace = raw.targetWorkspace as MigrationSourceWorkspace;
  const capturedAt = safeTimestamp(raw.capturedAt);
  const baseUpdatedAt = safeTimestamp(raw.baseUpdatedAt);
  const baseContentDigest = safeString(raw.baseContentDigest, 128);

  if (
    !targetRecordId ||
    !VALID_MIGRATION_WORKSPACES.has(targetWorkspace) ||
    capturedAt === undefined ||
    baseUpdatedAt === undefined ||
    !baseContentDigest ||
    !/^[a-f0-9]{16,128}$/i.test(baseContentDigest) ||
    !isPlainObject(raw.overwrittenFields)
  ) {
    warnings?.push(`Rejected incomplete or invalid ${context}.`);
    return undefined;
  }

  const cleanFields: MigrationOverwriteFieldMap = {};
  for (const key of Object.keys(raw.overwrittenFields)) {
    if (key.length === 0 || key.length > MIGRATION_METADATA_LIMITS.maxExtraFieldKeyLength) {
      warnings?.push(`Dropped invalid field key in ${context}.overwrittenFields.`);
      continue;
    }
    const normalized = normalizeSnapshotValue(
      key,
      raw.overwrittenFields[key],
      targetWorkspace,
      warnings
    );
    if (normalized.ok) {
      cleanFields[key] = normalized.value;
    }
  }

  const cleanKeys = Object.keys(cleanFields);
  if (cleanKeys.length === 0) {
    warnings?.push(`Rejected empty ${context}.overwrittenFields.`);
    return undefined;
  }

  const actualByteSize = utf8ByteLength(JSON.stringify(cleanFields));
  if (actualByteSize > MIGRATION_METADATA_LIMITS.maxOverwriteSnapshotBytes) {
    warnings?.push(
      `Rejected oversized ${context} (${actualByteSize} bytes > ${MIGRATION_METADATA_LIMITS.maxOverwriteSnapshotBytes}).`
    );
    return undefined;
  }

  const cleanKeySet = new Set(cleanKeys);
  const hadOriginalFieldKeys = (
    safeStringArray(
      raw.hadOriginalFieldKeys,
      MIGRATION_METADATA_LIMITS.maxExtraFields,
      MIGRATION_METADATA_LIMITS.maxExtraFieldKeyLength
    ) ?? []
  ).filter((k) => cleanKeySet.has(k));

  return {
    snapshotVersion: 1,
    targetRecordId,
    targetWorkspace,
    capturedAt,
    baseUpdatedAt,
    baseContentDigest: baseContentDigest.toLowerCase(),
    overwrittenFields: cleanFields,
    hadOriginalFieldKeys: Array.from(new Set(hadOriginalFieldKeys)).sort(),
    byteSize: actualByteSize,
  };
}

// ---------------------------------------------------------------------------
// Migration Batch Record Validators (Q8: retained until user clears)
// ---------------------------------------------------------------------------

function validateMigrationBatchItem(
  raw: unknown,
  warnings?: string[],
  context = 'migrationBatch.item'
): MigrationBatchItem | undefined {
  if (!isPlainObject(raw)) {
    warnings?.push(`Dropped invalid ${context} (expected plain object).`);
    return undefined;
  }

  for (const key of Object.keys(raw)) {
    if (DANGEROUS_KEYS.has(key)) {
      warnings?.push(`Blocked dangerous key "${key}" in ${context}.`);
    } else if (!BATCH_ITEM_ALLOWED_KEYS.has(key)) {
      warnings?.push(`Ignored unknown key "${key}" in ${context}.`);
    }
  }

  const sourceRecordId = safeNonEmptyId(raw.sourceRecordId);
  const destinationRecordId = safeNonEmptyId(raw.destinationRecordId);
  const direction = raw.direction as MigrationDirection;
  const action = raw.action as MigrationBatchAction;

  if (
    !sourceRecordId ||
    !destinationRecordId ||
    !VALID_MIGRATION_DIRECTIONS.has(direction) ||
    !VALID_BATCH_ACTIONS.has(action)
  ) {
    warnings?.push(`Dropped incomplete or invalid ${context}.`);
    return undefined;
  }

  const out: MigrationBatchItem = {
    sourceRecordId,
    destinationRecordId,
    direction,
    action,
  };

  if (typeof raw.sourceContentDigest === 'string' && /^[a-f0-9]{16,128}$/i.test(raw.sourceContentDigest)) {
    out.sourceContentDigest = raw.sourceContentDigest.toLowerCase();
  }
  if (
    typeof raw.destinationContentDigestAtMigration === 'string' &&
    /^[a-f0-9]{16,128}$/i.test(raw.destinationContentDigestAtMigration)
  ) {
    out.destinationContentDigestAtMigration = raw.destinationContentDigestAtMigration.toLowerCase();
  }
  const destUpdated = safeTimestamp(raw.destinationUpdatedAtAtMigration);
  if (destUpdated !== undefined) out.destinationUpdatedAtAtMigration = destUpdated;

  const sharedAssetId = safeNonEmptyId(raw.sharedAssetId);
  if (sharedAssetId) out.sharedAssetId = sharedAssetId;

  const errorMessage = safeString(raw.errorMessage, MIGRATION_METADATA_LIMITS.maxShortStringLength);
  if (errorMessage) out.errorMessage = errorMessage;

  if (raw.overwriteSnapshot !== undefined) {
    const snap = validateMigrationOverwriteSnapshot(
      raw.overwriteSnapshot,
      warnings,
      `${context}.overwriteSnapshot`
    );
    if (snap) out.overwriteSnapshot = snap;
  }

  return out;
}

export function validateMigrationBatchRecord(
  raw: unknown,
  warnings?: string[]
): MigrationBatchRecord | undefined {
  if (!isPlainObject(raw)) {
    warnings?.push('Dropped invalid migration batch entry (expected plain object).');
    return undefined;
  }

  for (const key of Object.keys(raw)) {
    if (DANGEROUS_KEYS.has(key)) {
      warnings?.push(`Blocked dangerous key "${key}" in migration batch.`);
    } else if (!BATCH_RECORD_ALLOWED_KEYS.has(key)) {
      warnings?.push(`Ignored unknown key "${key}" in migration batch.`);
    }
  }

  const id = safeNonEmptyId(raw.id);
  const direction = raw.direction as MigrationDirection;
  const createdAt = safeTimestamp(raw.createdAt);
  const createdInMode = raw.createdInMode as WorkspaceMode;
  const status = raw.status as MigrationBatchStatus;

  if (
    !id ||
    !VALID_MIGRATION_DIRECTIONS.has(direction) ||
    createdAt === undefined ||
    !VALID_WORKSPACE_MODES.has(createdInMode) ||
    !VALID_BATCH_STATUSES.has(status) ||
    !Array.isArray(raw.items)
  ) {
    warnings?.push(`Dropped invalid migration batch record "${String(raw.id ?? '')}".`);
    return undefined;
  }

  const items: MigrationBatchItem[] = [];
  const cap = Math.min(raw.items.length, MIGRATION_METADATA_LIMITS.maxBatchItems);
  if (raw.items.length > cap) {
    warnings?.push(`Migration batch "${id}" items truncated at safety cap (${cap}).`);
  }
  for (let i = 0; i < cap; i++) {
    const item = validateMigrationBatchItem(raw.items[i], warnings, `migrationBatch[${id}].items[${i}]`);
    if (item) items.push(item);
  }

  const out: MigrationBatchRecord = {
    id,
    direction,
    createdAt,
    createdInMode,
    status,
    sourceCount: safeNonNegativeInt(raw.sourceCount) ?? items.length,
    createdCount: safeNonNegativeInt(raw.createdCount) ?? items.filter((i) => i.action === 'created').length,
    updatedCount: safeNonNegativeInt(raw.updatedCount) ?? items.filter((i) => i.action === 'updated').length,
    skippedCount: safeNonNegativeInt(raw.skippedCount) ?? items.filter((i) => i.action === 'skipped').length,
    failedCount: safeNonNegativeInt(raw.failedCount) ?? items.filter((i) => i.action === 'failed').length,
    items,
  };

  const completedAt = safeTimestamp(raw.completedAt);
  if (completedAt !== undefined) out.completedAt = completedAt;

  if (typeof raw.flattenFolders === 'boolean') out.flattenFolders = raw.flattenFolders;

  const rolledBackAt = safeTimestamp(raw.rolledBackAt);
  if (rolledBackAt !== undefined) out.rolledBackAt = rolledBackAt;

  const rollbackItemCount = safeNonNegativeInt(raw.rollbackItemCount);
  if (rollbackItemCount !== undefined) out.rollbackItemCount = rollbackItemCount;

  return out;
}

/**
 * Validates all `migration_batches` entries defensively without auto-deleting
 * valid history by count or age (Q8: retained until user explicitly clears).
 */
export function validateMigrationBatches(
  raw: unknown,
  warnings?: string[]
): MigrationBatchRecord[] {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) {
    warnings?.push('Ignored invalid migration_batches metadata (expected array).');
    return [];
  }
  const seen = new Set<string>();
  const valid: MigrationBatchRecord[] = [];
  for (const entry of raw) {
    const batch = validateMigrationBatchRecord(entry, warnings);
    if (!batch || seen.has(batch.id)) continue;
    seen.add(batch.id);
    valid.push(batch);
  }
  return valid;
}

// ---------------------------------------------------------------------------
// Buddy Permission Normalization & Non-Widening Merge
// ---------------------------------------------------------------------------

/**
 * Defensively normalizes a Research Library `buddyAccess` object so missing or
 * non-boolean values ALWAYS default to `false` (strict opt-in).
 */
export function sanitizeResearchBuddyAccess(
  raw: unknown,
  warnings?: string[]
): ResearchBuddyAccess {
  const base = createDefaultResearchBuddyAccess();
  if (!isPlainObject(raw)) {
    return base;
  }

  for (const key of BUDDY_ACCESS_BOOL_KEYS) {
    if (raw[key] === true) {
      base[key] = true;
    } else if (raw[key] !== undefined && raw[key] !== false) {
      warnings?.push(`Normalized non-boolean buddyAccess.${key} to false.`);
    }
  }

  if (isPlainObject(raw.buddyOverrides)) {
    const cleanOverrides: NonNullable<ResearchBuddyAccess['buddyOverrides']> = {};
    for (const buddyId of Object.keys(raw.buddyOverrides)) {
      if (DANGEROUS_KEYS.has(buddyId) || !buddyId.trim()) {
        warnings?.push(`Blocked unsafe buddyOverrides key "${buddyId}".`);
        continue;
      }
      const overrideRaw = raw.buddyOverrides[buddyId];
      if (!isPlainObject(overrideRaw)) continue;
      const cleanEntry: Partial<Omit<ResearchBuddyAccess, 'buddyOverrides'>> = {};
      for (const flag of BUDDY_ACCESS_BOOL_KEYS) {
        if (typeof overrideRaw[flag] === 'boolean') {
          cleanEntry[flag] = overrideRaw[flag];
        }
      }
      if (Object.keys(cleanEntry).length > 0) {
        cleanOverrides[buddyId] = cleanEntry;
      }
    }
    if (Object.keys(cleanOverrides).length > 0) {
      base.buddyOverrides = cleanOverrides;
    }
  }

  return base;
}

/**
 * Non-widening permission merge for Research Library records during backup merge.
 * Existing local permissions ALWAYS win so a backup can NEVER silently turn a
 * `false` permission into `true` or inject new permissive `buddyOverrides`.
 * If `existing` is missing/corrupted, defaults safely to all `false`.
 */
export function mergeResearchBuddyAccessNonWidening(
  existing: ResearchBuddyAccess | undefined,
  _incoming: ResearchBuddyAccess | undefined,
  warnings?: string[]
): ResearchBuddyAccess {
  if (!existing) {
    return createDefaultResearchBuddyAccess();
  }
  return sanitizeResearchBuddyAccess(existing, warnings);
}

// ---------------------------------------------------------------------------
// Restore Record Sanitizers (Additive Fields + Q3 Hard Strip + Q4 Timestamps)
// ---------------------------------------------------------------------------

export function sanitizeSourceReferenceForRestore(
  record: SourceReferenceRecord,
  warnings?: string[]
): SourceReferenceRecord {
  const raw = record as unknown as Record<string, unknown>;
  const clean: Record<string, unknown> = {};

  for (const key of Object.keys(raw)) {
    if (FORBIDDEN_TRACKER_KEYS.has(key)) {
      warnings?.push(
        `Stripped forbidden AI/permission field "${key}" from SourceReferenceRecord "${record.id}" during restore (Q3).`
      );
      continue;
    }
    clean[key] = raw[key];
  }

  // Validate additive optional fields defensively
  if (hasOwn(clean, 'folderPath')) {
    const fp = sanitizeFolderPath(
      clean.folderPath,
      warnings,
      `SourceReferenceRecord[${record.id}].folderPath`
    );
    if (fp) clean.folderPath = fp;
    else delete clean.folderPath;
  }

  if (hasOwn(clean, 'linkedResearchRecordId')) {
    const linked = safeNonEmptyId(clean.linkedResearchRecordId);
    if (linked) clean.linkedResearchRecordId = linked;
    else delete clean.linkedResearchRecordId;
  }

  if (hasOwn(clean, 'migrationProvenance')) {
    const prov = validateMigrationProvenance(
      clean.migrationProvenance,
      warnings,
      `SourceReferenceRecord[${record.id}].migrationProvenance`
    );
    if (prov) clean.migrationProvenance = prov;
    else delete clean.migrationProvenance;
  }

  if (hasOwn(clean, 'migratedExtras')) {
    const extras = validateSourceReferenceMigratedExtras(
      clean.migratedExtras,
      warnings,
      `SourceReferenceRecord[${record.id}].migratedExtras`
    );
    if (extras) clean.migratedExtras = extras;
    else delete clean.migratedExtras;
  }

  // Preserve original dateAdded / updatedAt timestamps verbatim when valid
  const origDateAdded = safeTimestamp(clean.dateAdded);
  const origUpdatedAt = safeTimestamp(clean.updatedAt);
  if (origDateAdded !== undefined) clean.dateAdded = origDateAdded;
  if (origUpdatedAt !== undefined) clean.updatedAt = origUpdatedAt;

  return clean as unknown as SourceReferenceRecord;
}

export function sanitizeResearchRecordForRestore(
  record: ResearchRecord,
  warnings?: string[]
): ResearchRecord {
  const raw = record as unknown as Record<string, unknown>;
  const clean: Record<string, unknown> = {};

  for (const key of Object.keys(raw)) {
    if (DANGEROUS_KEYS.has(key)) {
      warnings?.push(
        `Stripped dangerous key "${key}" from ResearchRecord "${record.id}" during restore.`
      );
      continue;
    }
    clean[key] = raw[key];
  }

  // Defensively sanitize buddyAccess booleans & overrides
  clean.buddyAccess = sanitizeResearchBuddyAccess(clean.buddyAccess, warnings);

  // Validate additive optional fields defensively
  if (hasOwn(clean, 'folderPath')) {
    const fp = sanitizeFolderPath(
      clean.folderPath,
      warnings,
      `ResearchRecord[${record.id}].folderPath`
    );
    if (fp) clean.folderPath = fp;
    else delete clean.folderPath;
  }

  if (hasOwn(clean, 'linkedSourceReferenceId')) {
    const linked = safeNonEmptyId(clean.linkedSourceReferenceId);
    if (linked) clean.linkedSourceReferenceId = linked;
    else delete clean.linkedSourceReferenceId;
  }

  if (hasOwn(clean, 'migrationProvenance')) {
    const prov = validateMigrationProvenance(
      clean.migrationProvenance,
      warnings,
      `ResearchRecord[${record.id}].migrationProvenance`
    );
    if (prov) clean.migrationProvenance = prov;
    else delete clean.migrationProvenance;
  }

  if (hasOwn(clean, 'migratedExtras')) {
    const extras = validateResearchMigratedExtras(
      clean.migratedExtras,
      warnings,
      `ResearchRecord[${record.id}].migratedExtras`
    );
    if (extras) clean.migratedExtras = extras;
    else delete clean.migratedExtras;
  }

  // Preserve original dateAdded / updatedAt timestamps verbatim when valid
  const origDateAdded = safeTimestamp(clean.dateAdded);
  const origUpdatedAt = safeTimestamp(clean.updatedAt);
  if (origDateAdded !== undefined) clean.dateAdded = origDateAdded;
  if (origUpdatedAt !== undefined) clean.updatedAt = origUpdatedAt;

  return clean as unknown as ResearchRecord;
}
