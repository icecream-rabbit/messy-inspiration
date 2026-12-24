import {
  ReferenceAssetRecord,
  ReferenceAttributionRequirement,
  ReferenceCommercialUse,
  ReferenceCopyrightStatus,
  ReferenceLinkStatus,
  ReferenceType,
  ReferenceUsagePermission,
  ResearchEvidenceStrength,
  ResearchMigratedExtras,
  ResearchRecord,
  ResearchSourceOriginKind,
  ResearchVerificationStatus,
  SourceReferenceMigratedExtras,
  SourceReferenceRecord,
} from '../types/models';
import {
  applyFolderHierarchyPolicy,
  classifyAndParseJsonDataset,
  classifyImportFileKind,
  formatFolderHierarchyLabel,
  inspectAndOpenZipArchive,
  isQuarantinedUntrustedKey,
  isSafeHttpUrl,
  parseAndValidateCsv,
  parseMarkdownDocument,
  readZipEntryBytesSafely,
  validateArchiveEntryPath,
  ZIP_SAFETY_LIMITS,
  ZipSecurityViolation,
} from './bulkImportParsers';
import {
  mergeResearchBuddyAccessNonWidening,
  MIGRATION_METADATA_LIMITS,
  sanitizeFolderPath,
  validateResearchMigratedExtras,
  validateSourceReferenceMigratedExtras,
} from './migrationMetadata';
import {
  computeBlobSha256,
  createOptionalImageThumbnail,
} from './referenceAssets';
import {
  createDefaultResearchBuddyAccess,
  VALID_ATTRIBUTION,
  VALID_COMMERCIAL,
  VALID_COPYRIGHT,
  VALID_EVIDENCE_STRENGTH,
  VALID_LINK_STATUS,
  VALID_PERMISSION,
  VALID_REF_TYPES,
  VALID_RESEARCH_ORIGIN,
  VALID_VERIFICATION_STATUS,
} from '../utils/referenceUtils';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type BulkImportDestination = 'source_reference_tracker' | 'research_library';

export type BulkImportDuplicatePolicy = 'skip' | 'keep_both' | 'update_existing';

export type BulkImportFormatKind =
  | 'native_tracker_markdown'
  | 'native_research_markdown'
  | 'native_backup_zip'
  | 'native_backup_json'
  | 'generic_zip'
  | 'generic_json'
  | 'csv'
  | 'markdown'
  | 'text'
  | 'image'
  | 'pdf'
  | 'unsupported';

export type AttachmentAvailability =
  | 'matched_existing'
  | 'matched_in_batch'
  | 'new_binary'
  | 'missing'
  | 'none';

export interface BulkImportInputFile {
  file: File;
  /** Optional relative path from folder picker (`webkitRelativePath`). */
  relativePath?: string;
}

export interface BulkImportOptions {
  destination: BulkImportDestination;
  duplicatePolicy?: BulkImportDuplicatePolicy;
  flattenFolders?: boolean;
  defaultFolderName?: string;
  defaultCategory?: string;
  defaultTags?: string[];
  concurrency?: number;
  chunkSize?: number;
}

export interface BulkImportExistingState {
  sourceReferences: SourceReferenceRecord[];
  researchRecords: ResearchRecord[];
  referenceAssets: ReferenceAssetRecord[];
}

export interface BulkImportStorageAdapter {
  readExisting: () => Promise<BulkImportExistingState>;
  saveSourceReferencesBatch: (records: SourceReferenceRecord[]) => Promise<void>;
  saveResearchRecordsBatch: (records: ResearchRecord[]) => Promise<void>;
  saveReferenceAssetsBatch: (assets: ReferenceAssetRecord[]) => Promise<void>;
}

export interface NativeMarkdownExportSummary {
  format: 'native_tracker_markdown' | 'native_research_markdown';
  sourceFileName: string;
  exportedAt?: string;
  declaredRecordCount: number | null;
  parsedRecordCount: number;
  countMismatch: boolean;
  validRecordCount: number;
  invalidRecordCount: number;
  expectedDestinationCount: number;
  warnings: string[];
}

export interface ParsedNativeRecordPayload {
  recordIndex: number;
  title: string;
  sourceUrl: string;
  creator: string;
  sourceName: string;
  publicationDate: string;
  periodDescribed: string;
  regionContext: string;
  subject: string;
  category: string;
  folderName: string;
  referenceType: ReferenceType;
  tags: string[];
  localFileName: string;
  detachedFromFile: boolean;
  contentHash: string;
  copyrightStatus: ReferenceCopyrightStatus;
  usagePermission: ReferenceUsagePermission;
  commercialUse: ReferenceCommercialUse;
  attribution: ReferenceAttributionRequirement;
  rightsNotes: string;
  licenseDetails: string;
  attributionText: string;
  linkStatus: ReferenceLinkStatus;
  verificationStatus: ResearchVerificationStatus;
  evidenceStrength: ResearchEvidenceStrength;
  sourceOriginKind: ResearchSourceOriginKind;
  isDeleted: boolean;
  notes: string;
  originalContent: string;
  /** Strictly quarantined from Source & Reference Tracker (Q3). */
  hasExcludedAiSection: boolean;
  dateAdded?: number;
  updatedAt?: number;
  extraFields?: Record<string, string | number | boolean | string[]>;
  isValid: boolean;
  invalidReason?: string;
  warnings: string[];
}

export interface NativeMarkdownParseResult {
  detected: boolean;
  format?: 'native_tracker_markdown' | 'native_research_markdown';
  exportedAt?: string;
  declaredRecordCount: number | null;
  parsedRecordCount: number;
  countMismatch: boolean;
  records: ParsedNativeRecordPayload[];
  warnings: string[];
}

export interface PlannedImportItem {
  planItemId: string;
  sourceFileName: string;
  relativePath: string;
  sourceFormat: BulkImportFormatKind;
  recordIndex?: number;
  title: string;
  sourceUrl: string;
  folderPath?: string[];
  folderName?: string;
  isValid: boolean;
  invalidReason?: string;
  isDuplicate: boolean;
  duplicateOfId?: string;
  duplicateReason?: 'content_hash' | 'source_url' | 'in_batch';
  attachmentStatus: AttachmentAvailability;
  expectedAction: 'create' | 'skip' | 'update' | 'invalid';
  warnings: string[];
  /** Internal payload kept for execution (never serialized into error reports). */
  payload: ParsedNativeRecordPayload & {
    binaryFile?: File | Blob;
    binaryMimeType?: string;
    binaryFileName?: string;
    binaryHash?: string;
    binarySize?: number;
    matchedAssetId?: string;
  };
}

export interface BulkImportFolderSummary {
  folderName: string;
  folderPath: string[];
  count: number;
}

export interface BulkImportPlan {
  planId: string;
  createdAt: number;
  destination: BulkImportDestination;
  options: Required<
    Pick<
      BulkImportOptions,
      'duplicatePolicy' | 'flattenFolders' | 'concurrency' | 'chunkSize'
    >
  > &
    Pick<BulkImportOptions, 'defaultFolderName' | 'defaultCategory' | 'defaultTags'>;
  detectedFormats: Record<string, number>;
  totalInputFiles: number;
  totalCandidateRecords: number;
  validCount: number;
  invalidCount: number;
  duplicateCount: number;
  createCount: number;
  updateCount: number;
  skipCount: number;
  matchedExistingAttachmentCount: number;
  matchedInBatchAttachmentCount: number;
  newAttachmentCount: number;
  missingAttachmentCount: number;
  folderSummary: BulkImportFolderSummary[];
  nativeMarkdownExports: NativeMarkdownExportSummary[];
  securityViolations: ZipSecurityViolation[];
  nativeBackupDetected?: {
    fileName: string;
    kind: 'native_backup_zip' | 'native_backup_json';
    backupVersion?: number;
  };
  warnings: string[];
  /** Actual unique uncompressed ZIP bytes read during planning (no double-counting). */
  zipBytesInflated?: number;
  items: PlannedImportItem[];
}

export interface BulkImportProgressSnapshot {
  total: number;
  processed: number;
  succeeded: number;
  created: number;
  updated: number;
  skipped: number;
  invalid: number;
  failed: number;
  currentLabel: string;
  status: 'planning' | 'importing' | 'completed' | 'partial' | 'failed' | 'cancelled';
}

export interface BulkImportErrorEntry {
  sourceFileName: string;
  recordIndex?: number;
  title?: string;
  phase: 'parse' | 'validate' | 'write';
  reason: string;
}

export interface BulkImportExecutionResult {
  status: 'completed' | 'partial' | 'failed' | 'cancelled';
  total: number;
  processed: number;
  succeeded: number;
  created: number;
  updated: number;
  skipped: number;
  invalid: number;
  failed: number;
  createdTrackerRecords: SourceReferenceRecord[];
  createdResearchRecords: ResearchRecord[];
  updatedTrackerRecords: SourceReferenceRecord[];
  updatedResearchRecords: ResearchRecord[];
  createdAssetCount: number;
  reusedAssetCount: number;
  failedAssetCount?: number;
  quotaExceeded?: boolean;
  errors: BulkImportErrorEntry[];
  warnings: string[];
  nativeMarkdownExports: NativeMarkdownExportSummary[];
}

// ---------------------------------------------------------------------------
// Native Multi-Record Markdown Export Parsers (Tracker & Research Library)
// ---------------------------------------------------------------------------

const TRACKER_BULLET_REGEX =
  /^- \*\*(Status|Source URL|Creator|Publisher \/ Platform|Publication Date|Category|Folder \/ Collection|Type|Tags|Local File|SHA-256|Rights|Rights Notes|Link Status)\*\*:\s*(.*)$/;

const RESEARCH_BULLET_REGEX =
  /^- \*\*(Status|Origin|Verification Status \(User\)|Evidence Strength|Source URL|Source Name|Author \/ Creator|Publication Date|Period Described|Region \/ Context|Subject|Category|Folder \/ Collection|Tags|Attachment|Copyright Status|License Details|Attribution)\*\*:\s*(.*)$/;

const RECORD_HEADING_REGEX = /^## (\d+)\.\s*(.*)$/;

function firstNonEmptyLineAfter(lines: string[], startIndex: number): string {
  for (let i = startIndex; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (trimmed.length > 0) return trimmed;
  }
  return '';
}

function parseTrackerRightsLine(raw: string): {
  copyrightStatus: ReferenceCopyrightStatus;
  usagePermission: ReferenceUsagePermission;
  commercialUse: ReferenceCommercialUse;
  attribution: ReferenceAttributionRequirement;
} {
  let copyrightStatus: ReferenceCopyrightStatus = 'unknown';
  let usagePermission: ReferenceUsagePermission = 'unknown';
  let commercialUse: ReferenceCommercialUse = 'unknown';
  let attribution: ReferenceAttributionRequirement = 'unknown';

  const parts = raw.split(',').map((p) => p.trim());
  for (const part of parts) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    const key = part.slice(0, eq).trim().toLowerCase();
    const val = part.slice(eq + 1).trim();
    if (key === 'copyright' && VALID_COPYRIGHT.has(val as ReferenceCopyrightStatus)) {
      copyrightStatus = val as ReferenceCopyrightStatus;
    } else if (key === 'permission' && VALID_PERMISSION.has(val as ReferenceUsagePermission)) {
      usagePermission = val as ReferenceUsagePermission;
    } else if (key === 'commercial' && VALID_COMMERCIAL.has(val as ReferenceCommercialUse)) {
      commercialUse = val as ReferenceCommercialUse;
    } else if (key === 'attribution' && VALID_ATTRIBUTION.has(val as ReferenceAttributionRequirement)) {
      attribution = val as ReferenceAttributionRequirement;
    }
  }
  return { copyrightStatus, usagePermission, commercialUse, attribution };
}

function makeBlankParsedPayload(index: number): ParsedNativeRecordPayload {
  return {
    recordIndex: index,
    title: '',
    sourceUrl: '',
    creator: '',
    sourceName: '',
    publicationDate: '',
    periodDescribed: '',
    regionContext: '',
    subject: '',
    category: '',
    folderName: '',
    referenceType: 'image',
    tags: [],
    localFileName: '',
    detachedFromFile: false,
    contentHash: '',
    copyrightStatus: 'unknown',
    usagePermission: 'unknown',
    commercialUse: 'unknown',
    attribution: 'unknown',
    rightsNotes: '',
    licenseDetails: '',
    attributionText: '',
    linkStatus: 'not_checked',
    verificationStatus: 'unverified',
    evidenceStrength: 'unverified',
    sourceOriginKind: 'user_import',
    isDeleted: false,
    notes: '',
    originalContent: '',
    hasExcludedAiSection: false,
    isValid: true,
    warnings: [],
  };
}

/**
 * Detects and parses a native Messy Inspiration Source & Reference Tracker
 * Markdown export (`exportReferencesToMarkdown` in `src/utils/referenceUtils.ts`).
 *
 * Guarantees:
 * - Recognizes `# Source & Reference Export` + `Exported:` + `Records: N`.
 * - Splits individual `## <index>. <title>` records reliably WITHOUT mistaking
 *   headings inside `### Notes` or fenced code blocks for record boundaries.
 * - Compares declared vs parsed record count and flags any mismatch explicitly.
 * - Never collapses multiple records into one document.
 */
export function parseNativeTrackerMarkdownExport(
  rawText: string,
  sourceFileName = 'source-reference-export.md'
): NativeMarkdownParseResult {
  const cleanText = rawText.charCodeAt(0) === 0xfeff ? rawText.slice(1) : rawText;
  const lines = cleanText.split(/\r?\n/);

  let firstIdx = 0;
  while (firstIdx < lines.length && lines[firstIdx].trim() === '') firstIdx++;
  if (firstIdx >= lines.length || lines[firstIdx].trim() !== '# Source & Reference Export') {
    return {
      detected: false,
      declaredRecordCount: null,
      parsedRecordCount: 0,
      countMismatch: false,
      records: [],
      warnings: [],
    };
  }

  let exportedAt: string | undefined;
  let declaredRecordCount: number | null = null;
  let bodyStartIdx = firstIdx + 1;

  for (let i = firstIdx + 1; i < Math.min(lines.length, firstIdx + 20); i++) {
    const trimmed = lines[i].trim();
    if (trimmed === '---') {
      bodyStartIdx = i + 1;
      break;
    }
    const expMatch = trimmed.match(/^Exported:\s*(.+)$/);
    if (expMatch) exportedAt = expMatch[1].trim();
    const recMatch = trimmed.match(/^Records:\s*(\d+)$/);
    if (recMatch) declaredRecordCount = Number.parseInt(recMatch[1], 10);
  }

  const warnings: string[] = [];
  const rawBlocks: Array<{ index: number; headingTitle: string; lines: string[] }> = [];
  let activeBlock: { index: number; headingTitle: string; lines: string[] } | null = null;
  let inNotes = false;
  let inCodeFence = false;

  for (let i = bodyStartIdx; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    if (/^```/.test(trimmed)) {
      inCodeFence = !inCodeFence;
      if (activeBlock) activeBlock.lines.push(line);
      continue;
    }

    if (!inCodeFence) {
      const headingMatch = trimmed.match(RECORD_HEADING_REGEX);
      if (headingMatch) {
        const nextLine = firstNonEmptyLineAfter(lines, i + 1);
        const looksLikeRecordStart = TRACKER_BULLET_REGEX.test(nextLine);
        if (!activeBlock || !inNotes || looksLikeRecordStart) {
          // Only split inside Notes when followed by verified native bullet metadata
          if (!inNotes || looksLikeRecordStart) {
            if (activeBlock) rawBlocks.push(activeBlock);
            activeBlock = {
              index: Number.parseInt(headingMatch[1], 10),
              headingTitle: headingMatch[2].trim(),
              lines: [],
            };
            inNotes = false;
            continue;
          }
        }
      }

      if (activeBlock && trimmed === '### Notes' && !inNotes) {
        inNotes = true;
        activeBlock.lines.push(line);
        continue;
      }
    }

    if (activeBlock) {
      activeBlock.lines.push(line);
    }
  }
  if (activeBlock) rawBlocks.push(activeBlock);

  const records: ParsedNativeRecordPayload[] = [];
  for (const block of rawBlocks) {
    const payload = makeBlankParsedPayload(block.index);
    payload.title = block.headingTitle;
    payload.sourceOriginKind = 'user_import';
    payload.verificationStatus = 'unverified';
    payload.evidenceStrength = 'unverified';

    let readingNotes = false;
    const noteLines: string[] = [];

    for (const line of block.lines) {
      const trimmed = line.trim();
      if (!readingNotes) {
        if (trimmed === '### Notes') {
          readingNotes = true;
          continue;
        }
        if (trimmed === '') continue;
        const bullet = trimmed.match(TRACKER_BULLET_REGEX);
        if (bullet) {
          const field = bullet[1];
          const val = bullet[2].trim();
          switch (field) {
            case 'Status':
              if (val.toLowerCase() === 'in trash') payload.isDeleted = true;
              break;
            case 'Source URL':
              payload.sourceUrl = val;
              break;
            case 'Creator':
              payload.creator = val;
              break;
            case 'Publisher / Platform':
              payload.sourceName = val;
              break;
            case 'Publication Date':
              payload.publicationDate = val;
              break;
            case 'Category':
              payload.category = val;
              break;
            case 'Folder / Collection':
              payload.folderName = val;
              break;
            case 'Type': {
              const t = val as ReferenceType;
              if (VALID_REF_TYPES.has(t)) payload.referenceType = t;
              else {
                payload.referenceType = 'other';
                payload.warnings.push(`Unknown reference type "${val}" normalized to "other".`);
              }
              break;
            }
            case 'Tags':
              payload.tags = val
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean);
              break;
            case 'Local File':
              if (val.endsWith(' (detached)')) {
                payload.detachedFromFile = true;
                payload.localFileName = val.slice(0, -' (detached)'.length).trim();
              } else {
                payload.localFileName = val;
              }
              break;
            case 'SHA-256':
              payload.contentHash = val.replace(/^`|`$/g, '').trim().toLowerCase();
              break;
            case 'Rights': {
              const rights = parseTrackerRightsLine(val);
              payload.copyrightStatus = rights.copyrightStatus;
              payload.usagePermission = rights.usagePermission;
              payload.commercialUse = rights.commercialUse;
              payload.attribution = rights.attribution;
              break;
            }
            case 'Rights Notes':
              payload.rightsNotes = val;
              break;
            case 'Link Status':
              if (VALID_LINK_STATUS.has(val as ReferenceLinkStatus)) {
                payload.linkStatus = val as ReferenceLinkStatus;
              } else {
                payload.warnings.push(`Ignored invalid link status "${val}".`);
              }
              break;
          }
        }
      } else {
        noteLines.push(line);
      }
    }

    // Trim only trailing blank lines added by exporter between records
    while (noteLines.length > 0 && noteLines[noteLines.length - 1].trim() === '') {
      noteLines.pop();
    }
    payload.notes = noteLines.join('\n');

    // Validate record independently (never abort the full 958-record import for one bad row)
    if (payload.sourceUrl && !isSafeHttpUrl(payload.sourceUrl)) {
      payload.isValid = false;
      payload.invalidReason = `Record #${block.index} has an invalid or unsupported URL scheme: "${payload.sourceUrl}".`;
    } else if (!payload.title && !payload.sourceUrl && !payload.localFileName) {
      payload.isValid = false;
      payload.invalidReason = `Record #${block.index} is missing title, source URL, and local file name.`;
    }

    records.push(payload);
  }

  const parsedRecordCount = records.length;
  const countMismatch =
    declaredRecordCount !== null && declaredRecordCount !== parsedRecordCount;
  if (countMismatch) {
    warnings.push(
      `Count mismatch in "${sourceFileName}": header declares ${declaredRecordCount} records, but parsed ${parsedRecordCount} records.`
    );
  }

  return {
    detected: true,
    format: 'native_tracker_markdown',
    exportedAt,
    declaredRecordCount,
    parsedRecordCount,
    countMismatch,
    records,
    warnings,
  };
}

/**
 * Detects and parses a native Messy Inspiration AI Research Library
 * Markdown export (`exportResearchRecordsToMarkdown` in `src/utils/referenceUtils.ts`).
 *
 * Strictly flags and excludes AI-generated evaluation and copyright check
 * sections so they never leak into Source & Reference Tracker (Q3).
 */
export function parseNativeResearchMarkdownExport(
  rawText: string,
  sourceFileName = 'research-library-export.md'
): NativeMarkdownParseResult {
  const cleanText = rawText.charCodeAt(0) === 0xfeff ? rawText.slice(1) : rawText;
  const lines = cleanText.split(/\r?\n/);

  let firstIdx = 0;
  while (firstIdx < lines.length && lines[firstIdx].trim() === '') firstIdx++;
  if (firstIdx >= lines.length || lines[firstIdx].trim() !== '# AI Research Library Export') {
    return {
      detected: false,
      declaredRecordCount: null,
      parsedRecordCount: 0,
      countMismatch: false,
      records: [],
      warnings: [],
    };
  }

  let exportedAt: string | undefined;
  let declaredRecordCount: number | null = null;
  let bodyStartIdx = firstIdx + 1;

  for (let i = firstIdx + 1; i < Math.min(lines.length, firstIdx + 20); i++) {
    const trimmed = lines[i].trim();
    if (trimmed === '---') {
      bodyStartIdx = i + 1;
      break;
    }
    const expMatch = trimmed.match(/^Exported:\s*(.+)$/);
    if (expMatch) exportedAt = expMatch[1].trim();
    const recMatch = trimmed.match(/^Records:\s*(\d+)$/);
    if (recMatch) declaredRecordCount = Number.parseInt(recMatch[1], 10);
  }

  const warnings: string[] = [];
  const rawBlocks: Array<{ index: number; headingTitle: string; lines: string[] }> = [];
  let activeBlock: { index: number; headingTitle: string; lines: string[] } | null = null;
  let inSection: 'meta' | 'notes' | 'content' | 'ai' = 'meta';
  let inCodeFence = false;

  for (let i = bodyStartIdx; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    if (/^```/.test(trimmed)) {
      inCodeFence = !inCodeFence;
      if (activeBlock) activeBlock.lines.push(line);
      continue;
    }

    if (!inCodeFence) {
      const headingMatch = trimmed.match(RECORD_HEADING_REGEX);
      if (headingMatch) {
        const nextLine = firstNonEmptyLineAfter(lines, i + 1);
        const looksLikeRecordStart = RESEARCH_BULLET_REGEX.test(nextLine);
        if (!activeBlock || inSection === 'meta' || looksLikeRecordStart) {
          if (activeBlock) rawBlocks.push(activeBlock);
          activeBlock = {
            index: Number.parseInt(headingMatch[1], 10),
            headingTitle: headingMatch[2].trim(),
            lines: [],
          };
          inSection = 'meta';
          continue;
        }
      }

      if (activeBlock) {
        if (trimmed === '### User Notes') inSection = 'notes';
        else if (trimmed === '### Original User-Imported Content') inSection = 'content';
        else if (
          trimmed.startsWith('### AI Source Reliability Evaluation') ||
          trimmed.startsWith('### AI Copyright')
        ) {
          inSection = 'ai';
        }
      }
    }

    if (activeBlock) activeBlock.lines.push(line);
  }
  if (activeBlock) rawBlocks.push(activeBlock);

  const records: ParsedNativeRecordPayload[] = [];
  for (const block of rawBlocks) {
    const payload = makeBlankParsedPayload(block.index);
    payload.title = block.headingTitle;
    payload.referenceType = 'article';

    let section: 'meta' | 'notes' | 'content' | 'ai' = 'meta';
    const noteLines: string[] = [];
    const contentLines: string[] = [];

    for (const line of block.lines) {
      const trimmed = line.trim();
      if (trimmed === '### User Notes') {
        section = 'notes';
        continue;
      }
      if (trimmed === '### Original User-Imported Content') {
        section = 'content';
        continue;
      }
      if (
        trimmed.startsWith('### AI Source Reliability Evaluation') ||
        trimmed.startsWith('### AI Copyright')
      ) {
        section = 'ai';
        payload.hasExcludedAiSection = true;
        continue;
      }

      if (section === 'notes') {
        noteLines.push(line);
        continue;
      }
      if (section === 'content') {
        contentLines.push(line);
        continue;
      }
      if (section === 'ai') {
        // Intentionally never imported into Tracker or auto-trusted as AI state
        continue;
      }

      if (!trimmed) continue;
      const bullet = trimmed.match(RESEARCH_BULLET_REGEX);
      if (!bullet) continue;
      const field = bullet[1];
      const val = bullet[2].trim();

      switch (field) {
        case 'Status':
          if (val.toLowerCase() === 'in trash') payload.isDeleted = true;
          break;
        case 'Origin':
          if (VALID_RESEARCH_ORIGIN.has(val as ResearchSourceOriginKind)) {
            payload.sourceOriginKind = val as ResearchSourceOriginKind;
          }
          break;
        case 'Verification Status (User)':
          if (VALID_VERIFICATION_STATUS.has(val as ResearchVerificationStatus)) {
            payload.verificationStatus = val as ResearchVerificationStatus;
          }
          break;
        case 'Evidence Strength':
          if (VALID_EVIDENCE_STRENGTH.has(val as ResearchEvidenceStrength)) {
            payload.evidenceStrength = val as ResearchEvidenceStrength;
          }
          break;
        case 'Source URL':
          payload.sourceUrl = val;
          break;
        case 'Source Name':
          payload.sourceName = val;
          break;
        case 'Author / Creator':
          payload.creator = val;
          break;
        case 'Publication Date':
          payload.publicationDate = val;
          break;
        case 'Period Described':
          payload.periodDescribed = val;
          break;
        case 'Region / Context':
          payload.regionContext = val;
          break;
        case 'Subject':
          payload.subject = val;
          break;
        case 'Category':
          payload.category = val;
          break;
        case 'Folder / Collection':
          payload.folderName = val;
          break;
        case 'Tags':
          payload.tags = val.split(',').map((s) => s.trim()).filter(Boolean);
          break;
        case 'Attachment':
          payload.localFileName = val;
          break;
        case 'Copyright Status': {
          const [copyPart, usagePart] = val.split('|').map((p) => p.trim());
          if (VALID_COPYRIGHT.has(copyPart as ReferenceCopyrightStatus)) {
            payload.copyrightStatus = copyPart as ReferenceCopyrightStatus;
          }
          if (usagePart) {
            const uVal = usagePart.replace(/^\*\*Usage\*\*:\s*/, '').trim();
            if (VALID_PERMISSION.has(uVal as ReferenceUsagePermission)) {
              payload.usagePermission = uVal as ReferenceUsagePermission;
            }
          }
          break;
        }
        case 'License Details':
          payload.licenseDetails = val;
          break;
        case 'Attribution':
          payload.attributionText = val;
          break;
      }
    }

    while (noteLines.length > 0 && noteLines[noteLines.length - 1].trim() === '') noteLines.pop();
    while (contentLines.length > 0 && contentLines[contentLines.length - 1].trim() === '') {
      contentLines.pop();
    }
    payload.notes = noteLines.join('\n');
    payload.originalContent = contentLines.join('\n');

    if (payload.hasExcludedAiSection) {
      payload.warnings.push('Excluded AI evaluation section during Markdown import (never auto-trusted / Q3).');
    }

    if (payload.sourceUrl && !isSafeHttpUrl(payload.sourceUrl)) {
      payload.isValid = false;
      payload.invalidReason = `Record #${block.index} has an invalid or unsupported URL scheme: "${payload.sourceUrl}".`;
    } else if (!payload.title && !payload.sourceUrl && !payload.localFileName) {
      payload.isValid = false;
      payload.invalidReason = `Record #${block.index} is missing title, source URL, and attachment name.`;
    }

    records.push(payload);
  }

  const parsedRecordCount = records.length;
  const countMismatch =
    declaredRecordCount !== null && declaredRecordCount !== parsedRecordCount;
  if (countMismatch) {
    warnings.push(
      `Count mismatch in "${sourceFileName}": header declares ${declaredRecordCount} records, but parsed ${parsedRecordCount} records.`
    );
  }

  return {
    detected: true,
    format: 'native_research_markdown',
    exportedAt,
    declaredRecordCount,
    parsedRecordCount,
    countMismatch,
    records,
    warnings,
  };
}

// ---------------------------------------------------------------------------
// Folder Hierarchy & Normalization Helpers (Q5 & Q6)
// ---------------------------------------------------------------------------

function normalizeUrlForDedup(url: string): string {
  return url.trim().replace(/\/+$/, '').toLowerCase();
}

function splitFolderStringToSegments(rawFolder: string): string[] {
  if (!rawFolder.trim()) return [];
  const normalized = rawFolder.replace(/\\/g, '/');
  return normalized
    .split(/\s*\/\s*/)
    .map((s) => s.trim())
    .filter((s) => s && s !== '.' && s !== '..');
}

function resolveFolderAssignment(params: {
  sourceRelativeFolderPath: string[];
  recordFolderHint?: string;
  defaultFolderName?: string;
  flattenFolders: boolean;
}): { folderPath?: string[]; folderName?: string } {
  const defaultSegments = sanitizeFolderPath(
    splitFolderStringToSegments(params.defaultFolderName ?? '')
  );
  const hintSegments = sanitizeFolderPath(
    splitFolderStringToSegments(params.recordFolderHint ?? '')
  );
  const relSegments = sanitizeFolderPath(params.sourceRelativeFolderPath);
  const chosen =
    hintSegments && hintSegments.length > 0
      ? hintSegments
      : relSegments && relSegments.length > 0
        ? relSegments
        : [];

  const combined =
    defaultSegments && defaultSegments.length > 0
      ? [...defaultSegments, ...chosen]
      : chosen;

  const validated = sanitizeFolderPath(combined);
  // Shared non-destructive hierarchy policy with workspaceMigrationService.ts (Batch B-Fix 1):
  // always preserves full hierarchy in folderPath; folderName is full path when false, leaf when true.
  return applyFolderHierarchyPolicy(validated, params.flattenFolders);
}

function extractRelativeFolderSegments(relativePath?: string): string[] {
  if (!relativePath) return [];
  const check = validateArchiveEntryPath(
    relativePath.replace(/\\/g, '/'),
    ZIP_SAFETY_LIMITS.maxFolderDepth
  );
  if (!check.ok) return [];
  return check.folderPath;
}

function createPlanItemId(idx: number): string {
  return `imp_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`;
}

function buildExtrasFromPayloadForResearch(
  payload: ParsedNativeRecordPayload
): ResearchMigratedExtras | undefined {
  const raw: ResearchMigratedExtras = {};
  if (payload.commercialUse && payload.commercialUse !== 'unknown') {
    raw.commercialUse = payload.commercialUse;
  }
  if (payload.attribution && payload.attribution !== 'unknown') {
    raw.attribution = payload.attribution;
  }
  if (payload.linkStatus && payload.linkStatus !== 'not_checked') {
    raw.linkStatus = payload.linkStatus;
  }
  if (payload.detachedFromFile) {
    raw.detachedFromFile = true;
  }
  if (payload.extraFields && Object.keys(payload.extraFields).length > 0) {
    raw.extraFields = payload.extraFields;
  }
  return validateResearchMigratedExtras(raw);
}

function buildExtrasFromPayloadForTracker(
  payload: ParsedNativeRecordPayload
): SourceReferenceMigratedExtras | undefined {
  const raw: SourceReferenceMigratedExtras = {};
  if (payload.periodDescribed) raw.periodDescribed = payload.periodDescribed;
  if (payload.regionContext) raw.regionContext = payload.regionContext;
  if (payload.subject) raw.subject = payload.subject;
  if (payload.originalContent) raw.originalContent = payload.originalContent;
  if (payload.licenseDetails) raw.licenseDetails = payload.licenseDetails;
  if (payload.attributionText) raw.attributionText = payload.attributionText;
  if (payload.extraFields && Object.keys(payload.extraFields).length > 0) {
    raw.extraFields = payload.extraFields;
  }
  // Strictly validated — Q3 hard-strips aiEvaluation, aiCopyrightAssessment, buddyAccess
  return validateSourceReferenceMigratedExtras(raw);
}

// ---------------------------------------------------------------------------
// Generic JSON Safe Field & Timestamp Extractors (Medium #4)
// ---------------------------------------------------------------------------

const MAX_SAFE_EPOCH_MS = 8_640_000_000_000_000;
const SHA256_HEX_REGEX = /^[a-f0-9]{64}$/i;
const ISO_DATE_HINT_REGEX = /^\d{4}-\d{2}-\d{2}/;

function readSafeJsonString(
  raw: unknown,
  fieldLabel: string,
  warnings: string[],
  maxLength: number = MIGRATION_METADATA_LIMITS.maxLongStringLength
): string {
  if (raw === undefined || raw === null || raw === '') return '';
  if (typeof raw !== 'string') {
    warnings.push(`Ignored non-string value for "${fieldLabel}" in generic JSON import.`);
    return '';
  }
  if (raw.includes('\0')) {
    warnings.push(`Ignored string containing null byte for "${fieldLabel}" in generic JSON import.`);
    return '';
  }
  const trimmed = raw.trim();
  if (trimmed.length > maxLength) {
    warnings.push(`Truncated oversized "${fieldLabel}" to ${maxLength} characters.`);
    return trimmed.slice(0, maxLength);
  }
  return trimmed;
}

function readSafeJsonTimestamp(
  raw: unknown,
  fieldLabel: string,
  warnings: string[]
): number | undefined {
  if (raw === undefined || raw === null || raw === '') return undefined;
  if (typeof raw === 'number') {
    if (Number.isFinite(raw) && raw >= 0 && raw <= MAX_SAFE_EPOCH_MS) {
      return raw;
    }
    warnings.push(`Ignored invalid numeric timestamp for "${fieldLabel}" in generic JSON import.`);
    return undefined;
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (ISO_DATE_HINT_REGEX.test(trimmed)) {
      const parsed = Date.parse(trimmed);
      if (Number.isFinite(parsed) && parsed >= 0 && parsed <= MAX_SAFE_EPOCH_MS) {
        return parsed;
      }
    }
    warnings.push(`Ignored invalid date string for "${fieldLabel}" in generic JSON import.`);
    return undefined;
  }
  warnings.push(`Ignored invalid timestamp type for "${fieldLabel}" in generic JSON import.`);
  return undefined;
}

function findNestedQuarantinedKeys(
  value: unknown,
  depth = 0,
  seen = new WeakSet<object>()
): string[] {
  if (!value || typeof value !== 'object' || depth > 6) return [];
  const obj = value as object;
  if (seen.has(obj)) return [];
  seen.add(obj);
  const found: string[] = [];
  if (Array.isArray(value)) {
    for (const item of value) {
      found.push(...findNestedQuarantinedKeys(item, depth + 1, seen));
    }
    return found;
  }
  for (const key of Object.keys(value as Record<string, unknown>)) {
    if (isQuarantinedUntrustedKey(key)) {
      found.push(key);
    }
    found.push(...findNestedQuarantinedKeys((value as Record<string, unknown>)[key], depth + 1, seen));
  }
  return found;
}

const GENERIC_JSON_MAPPED_KEYS: ReadonlySet<string> = new Set([
  'title',
  'name',
  'sourceUrl',
  'url',
  'link',
  'creator',
  'author',
  'authorOrCreator',
  'publisher',
  'publisherOrPlatform',
  'platform',
  'sourceName',
  'publicationDate',
  'date',
  'periodDescribed',
  'regionContext',
  'subject',
  'category',
  'folderName',
  'folderPath',
  'tags',
  'notes',
  'userNotes',
  'description',
  'originalContent',
  'content',
  'excerpt',
  'referenceType',
  'sourceType',
  'type',
  'copyrightStatus',
  'usagePermission',
  'commercialUse',
  'attribution',
  'rightsNotes',
  'licenseDetails',
  'attributionText',
  'contentHash',
  'dateAdded',
  'updatedAt',
]);

function extractSafeGenericJsonExtraFields(
  record: Record<string, unknown>,
  warnings: string[]
): Record<string, string | number | boolean | string[]> | undefined {
  const extras: Record<string, string | number | boolean | string[]> = {};
  let count = 0;

  for (const key of Object.keys(record)) {
    if (GENERIC_JSON_MAPPED_KEYS.has(key)) continue;

    if (isQuarantinedUntrustedKey(key)) {
      warnings.push(
        `Quarantined restricted field "${key}" from generic JSON extraFields (Q3).`
      );
      continue;
    }

    if (key.length === 0 || key.length > MIGRATION_METADATA_LIMITS.maxExtraFieldKeyLength) {
      warnings.push(`Skipped out-of-range extra field key in generic JSON import.`);
      continue;
    }

    if (count >= MIGRATION_METADATA_LIMITS.maxExtraFields) {
      warnings.push(
        `Truncated generic JSON extraFields to ${MIGRATION_METADATA_LIMITS.maxExtraFields} entries.`
      );
      break;
    }

    const val = record[key];
    if (val === undefined || val === null) continue;

    if (typeof val === 'string') {
      if (val.includes('\0')) {
        warnings.push(`Skipped extra field "${key}" containing a null byte.`);
        continue;
      }
      extras[key] =
        val.length > MIGRATION_METADATA_LIMITS.maxLongStringLength
          ? val.slice(0, MIGRATION_METADATA_LIMITS.maxLongStringLength)
          : val;
      count += 1;
    } else if (typeof val === 'number' && Number.isFinite(val)) {
      extras[key] = val;
      count += 1;
    } else if (typeof val === 'boolean') {
      extras[key] = val;
      count += 1;
    } else if (Array.isArray(val)) {
      const nestedForbidden = findNestedQuarantinedKeys(val);
      if (nestedForbidden.length > 0) {
        warnings.push(
          `Excluded nested restricted field(s) inside array "${key}" (${Array.from(
            new Set(nestedForbidden)
          ).join(', ')}) (Q3).`
        );
        continue;
      }
      const cleanArr: string[] = [];
      let hadInvalidItem = false;
      const cap = Math.min(val.length, MIGRATION_METADATA_LIMITS.maxArrayLength);
      for (let i = 0; i < cap; i++) {
        const elem = val[i];
        if (typeof elem === 'string' && !elem.includes('\0')) {
          cleanArr.push(
            elem.length > MIGRATION_METADATA_LIMITS.maxShortStringLength
              ? elem.slice(0, MIGRATION_METADATA_LIMITS.maxShortStringLength)
              : elem
          );
        } else {
          hadInvalidItem = true;
        }
      }
      if (hadInvalidItem) {
        warnings.push(
          `Dropped non-string or unsafe element(s) from array extra field "${key}".`
        );
      }
      if (cleanArr.length > 0 || val.length === 0) {
        extras[key] = cleanArr;
        count += 1;
      }
    } else if (typeof val === 'object') {
      const nestedForbidden = findNestedQuarantinedKeys(val);
      if (nestedForbidden.length > 0) {
        warnings.push(
          `Excluded nested object "${key}" containing forbidden field(s) (${Array.from(
            new Set(nestedForbidden)
          ).join(', ')}) (Q3).`
        );
      } else {
        warnings.push(
          `Skipped unsupported nested object extra field "${key}" (only flat primitives and string arrays are preserved).`
        );
      }
    }
  }

  return count > 0 ? extras : undefined;
}

// ---------------------------------------------------------------------------
// Unified ImportPlan Builder
// ---------------------------------------------------------------------------

interface StagedInputEntry {
  fileName: string;
  relativePath: string;
  folderSegments: string[];
  mimeType: string;
  size: number;
  readBytes: () => Promise<Uint8Array>;
  readText: () => Promise<string>;
  toBlob: () => Promise<Blob>;
}

/**
 * Inspects files, folders, and ZIP archives (enforcing Q7 safety limits BEFORE
 * extraction) and constructs a complete, previewable `BulkImportPlan`.
 *
 * - Never writes to IndexedDB during planning.
 * - Never collapses native multi-record Markdown exports into one record.
 * - Never matches duplicates by title alone (uses SHA-256 contentHash or URL).
 * - Opens each ZIP archive only once and inflates each binary entry at most once.
 */
export async function buildBulkImportPlan(
  inputs: BulkImportInputFile[],
  options: BulkImportOptions,
  adapter: BulkImportStorageAdapter,
  signal?: AbortSignal
): Promise<BulkImportPlan> {
  const duplicatePolicy: BulkImportDuplicatePolicy = options.duplicatePolicy ?? 'skip';
  const flattenFolders = Boolean(options.flattenFolders);
  const concurrency = Math.max(1, Math.min(options.concurrency ?? 3, 4));
  const chunkSize = Math.max(1, Math.min(options.chunkSize ?? 50, 200));

  const throwIfAborted = () => {
    if (signal?.aborted) {
      const err = new Error('Bulk import planning was cancelled.');
      err.name = 'AbortError';
      throw err;
    }
  };

  throwIfAborted();

  const existing = await adapter.readExisting();
  const warnings: string[] = [];
  const securityViolations: ZipSecurityViolation[] = [];
  const detectedFormats: Record<string, number> = {};
  const nativeMarkdownExports: NativeMarkdownExportSummary[] = [];
  let nativeBackupDetected: BulkImportPlan['nativeBackupDetected'];
  let totalZipBytesInflated = 0;
  let sawGenericZip = false;

  const bumpFormat = (fmt: BulkImportFormatKind) => {
    detectedFormats[fmt] = (detectedFormats[fmt] ?? 0) + 1;
  };

  // Existing lookup indexes for duplicate detection & shared asset matching
  const existingAssetsByHash = new Map<string, ReferenceAssetRecord>();
  for (const a of existing.referenceAssets) {
    if (a.hash) existingAssetsByHash.set(a.hash.toLowerCase(), a);
  }

  const destHashToRecordId = new Map<string, string>();
  const destUrlToRecordId = new Map<string, string>();

  if (options.destination === 'source_reference_tracker') {
    for (const r of existing.sourceReferences) {
      if (r.isDeleted) continue;
      if (r.contentHash) destHashToRecordId.set(r.contentHash.toLowerCase(), r.id);
      if (r.sourceUrl) destUrlToRecordId.set(normalizeUrlForDedup(r.sourceUrl), r.id);
    }
  } else {
    for (const r of existing.researchRecords) {
      if (r.isDeleted) continue;
      if (r.contentHash) destHashToRecordId.set(r.contentHash.toLowerCase(), r.id);
      if (r.sourceUrl) destUrlToRecordId.set(normalizeUrlForDedup(r.sourceUrl), r.id);
    }
  }

  // Stage files (expanding generic ZIP archives safely via single-load handle)
  const stagedEntries: StagedInputEntry[] = [];

  for (const input of inputs) {
    throwIfAborted();
    const fileName = input.file.name;
    const relPath = input.relativePath || fileName;
    const lower = fileName.toLowerCase();

    if (lower.endsWith('.zip')) {
      const zipBytes = new Uint8Array(await input.file.arrayBuffer());
      throwIfAborted();
      const { report, zip } = await inspectAndOpenZipArchive(zipBytes);
      if (!report.ok) {
        if (report.archiveKind === 'native_backup') {
          bumpFormat('native_backup_zip');
          nativeBackupDetected = {
            fileName,
            kind: 'native_backup_zip',
            backupVersion: report.backupVersion,
          };
        } else {
          bumpFormat('generic_zip');
        }
        securityViolations.push(...report.securityViolations);
        for (const v of report.securityViolations) {
          warnings.push(`Rejected ZIP "${fileName}": ${v.message}`);
        }
        continue;
      }
      if (report.archiveKind === 'native_backup') {
        bumpFormat('native_backup_zip');
        nativeBackupDetected = {
          fileName,
          kind: 'native_backup_zip',
          backupVersion: report.backupVersion,
        };
        warnings.push(
          `"${fileName}" is a native Messy Inspiration backup ZIP (v${report.backupVersion ?? '?'}). Use Settings → Backup & Restore to restore full backups.`
        );
        continue;
      }

      if (!zip) {
        bumpFormat('generic_zip');
        warnings.push(`Could not open ZIP "${fileName}".`);
        continue;
      }

      bumpFormat('generic_zip');
      sawGenericZip = true;
      warnings.push(...report.warnings);

      let zipBytesInflated = 0;

      for (const entry of report.entries) {
        const zipObj = zip.file(entry.normalizedPath);
        if (!zipObj) continue;
        const mimeGuess =
          entry.kind === 'image'
            ? `image/${entry.fileName.split('.').pop()?.toLowerCase() === 'jpg' ? 'jpeg' : entry.fileName.split('.').pop()?.toLowerCase() || 'png'}`
            : entry.kind === 'pdf'
              ? 'application/pdf'
              : entry.kind === 'json'
                ? 'application/json'
                : entry.kind === 'csv'
                  ? 'text/csv'
                  : entry.kind === 'markdown'
                    ? 'text/markdown'
                    : 'application/octet-stream';

        let entryBytesAccounted = false;
        const readEntryBytesOnceAccounted = async (): Promise<Uint8Array> => {
          throwIfAborted();
          const remaining = entryBytesAccounted
            ? ZIP_SAFETY_LIMITS.maxFileUncompressedBytes
            : ZIP_SAFETY_LIMITS.maxTotalUncompressedBytes - zipBytesInflated;
          if (remaining <= 0) {
            throw new Error(
              `ZIP archive "${fileName}" exceeded the maximum allowed total uncompressed size (${Math.round(
                ZIP_SAFETY_LIMITS.maxTotalUncompressedBytes / (1024 * 1024 * 1024)
              )} GB).`
            );
          }
          const bytes = await readZipEntryBytesSafely(zipObj, {
            maxFileUncompressedBytes: Math.min(
              ZIP_SAFETY_LIMITS.maxFileUncompressedBytes,
              remaining
            ),
            maxCompressionRatio: ZIP_SAFETY_LIMITS.maxCompressionRatio,
            expectedCompressedSize: entry.compressedSize,
            expectedMethod: entry.method,
            signal,
          });
          if (!entryBytesAccounted) {
            entryBytesAccounted = true;
            zipBytesInflated += bytes.byteLength;
            totalZipBytesInflated += bytes.byteLength;
          }
          return bytes;
        };

        stagedEntries.push({
          fileName: entry.fileName,
          relativePath: entry.normalizedPath,
          folderSegments: entry.folderPath,
          mimeType: mimeGuess,
          size: entry.uncompressedSize,
          readBytes: readEntryBytesOnceAccounted,
          readText: async () => {
            const bytes = await readEntryBytesOnceAccounted();
            return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
          },
          toBlob: async () => {
            const bytes = await readEntryBytesOnceAccounted();
            const copy = bytes.buffer.slice(
              bytes.byteOffset,
              bytes.byteOffset + bytes.byteLength
            ) as ArrayBuffer;
            return new Blob([copy], { type: mimeGuess });
          },
        });
      }
      continue;
    }

    stagedEntries.push({
      fileName,
      relativePath: relPath,
      folderSegments: extractRelativeFolderSegments(input.relativePath),
      mimeType: input.file.type || '',
      size: input.file.size,
      readBytes: async () => new Uint8Array(await input.file.arrayBuffer()),
      readText: async () => input.file.text(),
      toBlob: async () => input.file,
    });
  }

  // First pass: extract & SHA-256 hash each binary entry ONCE (no double inflation
  // and no double byte accounting). Release temporary maps in `finally` on abort/exit.
  const batchBinaryHashMap = new Map<
    string,
    { blob: Blob; mimeType: string; fileName: string; size: number }
  >();
  const stagedBinaryInfo = new Map<
    number,
    { hash: string; mimeType: string; fileName: string; size: number }
  >();
  const stagedBinaryErrors = new Map<number, string>();
  const items: PlannedImportItem[] = [];

  try {
    for (let i = 0; i < stagedEntries.length; i++) {
      throwIfAborted();
      const entry = stagedEntries[i];
      const kind = classifyImportFileKind(entry.fileName, entry.mimeType);
      if ((kind === 'image' || kind === 'pdf') && entry.size > 0) {
        try {
          const blob = await entry.toBlob();
          throwIfAborted();
          const hash = (await computeBlobSha256(blob)).toLowerCase();
          const mimeType = entry.mimeType || blob.type || 'application/octet-stream';
          stagedBinaryInfo.set(i, {
            hash,
            mimeType,
            fileName: entry.fileName,
            size: blob.size,
          });
          if (!batchBinaryHashMap.has(hash)) {
            batchBinaryHashMap.set(hash, {
              blob,
              mimeType,
              fileName: entry.fileName,
              size: blob.size,
            });
          }
        } catch (err) {
          if (err instanceof Error && err.name === 'AbortError') {
            throw err;
          }
          const msg = err instanceof Error ? err.message : String(err);
          stagedBinaryErrors.set(i, msg);
          warnings.push(`Failed to read binary file "${entry.fileName}": ${msg}`);
        }
      }
    }

  // Second pass: build PlannedImportItem list (reusing pre-read binary Blobs/hashes)
  const seenBatchHashes = new Set<string>();
  const seenBatchUrls = new Set<string>();
  const pushCandidate = (params: {
    sourceFileName: string;
    relativePath: string;
    sourceFormat: BulkImportFormatKind;
    recordIndex?: number;
    folderSegments: string[];
    payload: ParsedNativeRecordPayload;
    binaryBlob?: Blob;
    binaryMimeType?: string;
    binaryFileName?: string;
    binaryHash?: string;
    binarySize?: number;
  }) => {
    const folder = resolveFolderAssignment({
      sourceRelativeFolderPath: params.folderSegments,
      recordFolderHint: params.payload.folderName,
      defaultFolderName: options.defaultFolderName,
      flattenFolders,
    });

    const hashKey = (params.binaryHash || params.payload.contentHash || '').toLowerCase();
    const urlKey = params.payload.sourceUrl
      ? normalizeUrlForDedup(params.payload.sourceUrl)
      : '';

    let attachmentStatus: AttachmentAvailability = 'none';
    let matchedAssetId: string | undefined;
    let finalBinaryBlob = params.binaryBlob;
    let finalBinaryMime = params.binaryMimeType;
    let finalBinaryName = params.binaryFileName;
    let finalBinarySize = params.binarySize;

    if (params.binaryBlob && hashKey) {
      const existingAsset = existingAssetsByHash.get(hashKey);
      if (existingAsset) {
        attachmentStatus = 'matched_existing';
        matchedAssetId = existingAsset.id;
        // Avoid retaining duplicate Blob references for assets already persisted locally
        finalBinaryBlob = undefined;
      } else {
        attachmentStatus = 'new_binary';
      }
    } else if (hashKey) {
      // Native Markdown / JSON reference with SHA-256 hash — match ONLY if real bytes exist
      const existingAsset = existingAssetsByHash.get(hashKey);
      const batchBinary = batchBinaryHashMap.get(hashKey);
      if (existingAsset) {
        attachmentStatus = 'matched_existing';
        matchedAssetId = existingAsset.id;
      } else if (batchBinary) {
        attachmentStatus = 'matched_in_batch';
        finalBinaryBlob = batchBinary.blob;
        finalBinaryMime = batchBinary.mimeType;
        finalBinaryName = batchBinary.fileName;
        finalBinarySize = batchBinary.size;
      } else {
        attachmentStatus = 'missing';
      }
    } else if (params.payload.localFileName && !params.payload.detachedFromFile) {
      attachmentStatus = 'missing';
    }

    // Duplicate detection: contentHash or normalized sourceUrl (never title alone)
    let isDuplicate = false;
    let duplicateOfId: string | undefined;
    let duplicateReason: PlannedImportItem['duplicateReason'];

    if (params.payload.isValid) {
      if (hashKey && destHashToRecordId.has(hashKey)) {
        isDuplicate = true;
        duplicateOfId = destHashToRecordId.get(hashKey);
        duplicateReason = 'content_hash';
      } else if (urlKey && destUrlToRecordId.has(urlKey)) {
        isDuplicate = true;
        duplicateOfId = destUrlToRecordId.get(urlKey);
        duplicateReason = 'source_url';
      } else if (hashKey && seenBatchHashes.has(hashKey)) {
        isDuplicate = true;
        duplicateReason = 'in_batch';
      } else if (urlKey && seenBatchUrls.has(urlKey)) {
        isDuplicate = true;
        duplicateReason = 'in_batch';
      }

      if (hashKey) seenBatchHashes.add(hashKey);
      if (urlKey) seenBatchUrls.add(urlKey);
    }

    let expectedAction: PlannedImportItem['expectedAction'];
    if (!params.payload.isValid) {
      expectedAction = 'invalid';
    } else if (isDuplicate) {
      if (duplicatePolicy === 'skip') expectedAction = 'skip';
      else if (duplicatePolicy === 'update_existing' && duplicateOfId) expectedAction = 'update';
      else expectedAction = 'create';
    } else {
      expectedAction = 'create';
    }

    items.push({
      planItemId: createPlanItemId(items.length),
      sourceFileName: params.sourceFileName,
      relativePath: params.relativePath,
      sourceFormat: params.sourceFormat,
      recordIndex: params.recordIndex,
      title:
        params.payload.title ||
        params.payload.localFileName ||
        params.payload.sourceUrl ||
        params.sourceFileName,
      sourceUrl: params.payload.sourceUrl,
      folderPath: folder.folderPath,
      folderName: folder.folderName,
      isValid: params.payload.isValid,
      invalidReason: params.payload.invalidReason,
      isDuplicate,
      duplicateOfId,
      duplicateReason,
      attachmentStatus,
      expectedAction,
      warnings: [...params.payload.warnings],
      payload: {
        ...params.payload,
        binaryFile: finalBinaryBlob,
        binaryMimeType: finalBinaryMime,
        binaryFileName: finalBinaryName,
        binaryHash: hashKey || undefined,
        binarySize: finalBinarySize,
        matchedAssetId,
      },
    });
  };

  for (let i = 0; i < stagedEntries.length; i++) {
    throwIfAborted();
    const entry = stagedEntries[i];
    const kind = classifyImportFileKind(entry.fileName, entry.mimeType);

    if (kind === 'unsupported') {
      bumpFormat('unsupported');
      const invalidPayload = makeBlankParsedPayload(1);
      invalidPayload.title = entry.fileName;
      invalidPayload.isValid = false;
      invalidPayload.invalidReason = `Unsupported file format: "${entry.fileName}".`;
      pushCandidate({
        sourceFileName: entry.fileName,
        relativePath: entry.relativePath,
        sourceFormat: 'unsupported',
        folderSegments: entry.folderSegments,
        payload: invalidPayload,
      });
      continue;
    }

    if (kind === 'image' || kind === 'pdf') {
      bumpFormat(kind);
      const payload = makeBlankParsedPayload(1);
      payload.title = entry.fileName.replace(/\.[^.]+$/, '');
      payload.localFileName = entry.fileName;
      payload.referenceType = kind === 'image' ? 'image' : 'document';
      payload.sourceOriginKind = 'user_import';
      const preReadErr = stagedBinaryErrors.get(i);
      const preRead = stagedBinaryInfo.get(i);
      if (entry.size === 0) {
        payload.isValid = false;
        payload.invalidReason = `File "${entry.fileName}" is empty (0 bytes).`;
        pushCandidate({
          sourceFileName: entry.fileName,
          relativePath: entry.relativePath,
          sourceFormat: kind,
          folderSegments: entry.folderSegments,
          payload,
        });
      } else if (preReadErr) {
        payload.isValid = false;
        payload.invalidReason = `Failed to read "${entry.fileName}": ${preReadErr}`;
        pushCandidate({
          sourceFileName: entry.fileName,
          relativePath: entry.relativePath,
          sourceFormat: kind,
          folderSegments: entry.folderSegments,
          payload,
        });
      } else if (preRead) {
        const cached = batchBinaryHashMap.get(preRead.hash);
        const blob = cached?.blob;
        if (!blob) {
          payload.isValid = false;
          payload.invalidReason = `Failed to retrieve cached bytes for "${entry.fileName}".`;
          pushCandidate({
            sourceFileName: entry.fileName,
            relativePath: entry.relativePath,
            sourceFormat: kind,
            folderSegments: entry.folderSegments,
            payload,
          });
        } else {
          pushCandidate({
            sourceFileName: entry.fileName,
            relativePath: entry.relativePath,
            sourceFormat: kind,
            folderSegments: entry.folderSegments,
            payload,
            binaryBlob: blob,
            binaryMimeType:
              preRead.mimeType || (kind === 'pdf' ? 'application/pdf' : 'image/png'),
            binaryFileName: preRead.fileName,
            binaryHash: preRead.hash,
            binarySize: preRead.size,
          });
        }
      } else {
        payload.isValid = false;
        payload.invalidReason = `Binary file "${entry.fileName}" could not be processed.`;
        pushCandidate({
          sourceFileName: entry.fileName,
          relativePath: entry.relativePath,
          sourceFormat: kind,
          folderSegments: entry.folderSegments,
          payload,
        });
      }
      continue;
    }

    let text = '';
    try {
      text = await entry.readText();
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        throw err;
      }
      const errFormat: BulkImportFormatKind = kind === 'json' ? 'generic_json' : kind;
      bumpFormat(errFormat);
      const payload = makeBlankParsedPayload(1);
      payload.title = entry.fileName;
      payload.isValid = false;
      payload.invalidReason = `Failed to read "${entry.fileName}": ${err instanceof Error ? err.message : String(err)}`;
      pushCandidate({
        sourceFileName: entry.fileName,
        relativePath: entry.relativePath,
        sourceFormat: errFormat,
        folderSegments: entry.folderSegments,
        payload,
      });
      continue;
    }

    if (kind === 'markdown') {
      // 1. Check native Source & Reference Tracker export FIRST (multi-record 958 → 958!)
      const trackerNative = parseNativeTrackerMarkdownExport(text, entry.fileName);
      if (trackerNative.detected) {
        bumpFormat('native_tracker_markdown');
        warnings.push(...trackerNative.warnings);
        const startItemCount = items.length;

        for (const rec of trackerNative.records) {
          pushCandidate({
            sourceFileName: entry.fileName,
            relativePath: entry.relativePath,
            sourceFormat: 'native_tracker_markdown',
            recordIndex: rec.recordIndex,
            folderSegments: entry.folderSegments,
            payload: rec,
          });
        }

        const slice = items.slice(startItemCount);
        const validRecs = slice.filter((x) => x.isValid).length;
        const invalidRecs = slice.length - validRecs;
        const expectedDest = slice.filter(
          (x) => x.expectedAction === 'create' || x.expectedAction === 'update'
        ).length;
        nativeMarkdownExports.push({
          format: 'native_tracker_markdown',
          sourceFileName: entry.fileName,
          exportedAt: trackerNative.exportedAt,
          declaredRecordCount: trackerNative.declaredRecordCount,
          parsedRecordCount: trackerNative.parsedRecordCount,
          countMismatch: trackerNative.countMismatch,
          validRecordCount: validRecs,
          invalidRecordCount: invalidRecs,
          expectedDestinationCount: expectedDest,
          warnings: trackerNative.warnings,
        });
        continue;
      }

      // 2. Check native AI Research Library Markdown export
      const researchNative = parseNativeResearchMarkdownExport(text, entry.fileName);
      if (researchNative.detected) {
        bumpFormat('native_research_markdown');
        warnings.push(...researchNative.warnings);
        const startItemCount = items.length;

        for (const rec of researchNative.records) {
          pushCandidate({
            sourceFileName: entry.fileName,
            relativePath: entry.relativePath,
            sourceFormat: 'native_research_markdown',
            recordIndex: rec.recordIndex,
            folderSegments: entry.folderSegments,
            payload: rec,
          });
        }

        const slice = items.slice(startItemCount);
        const validRecs = slice.filter((x) => x.isValid).length;
        const invalidRecs = slice.length - validRecs;
        const expectedDest = slice.filter(
          (x) => x.expectedAction === 'create' || x.expectedAction === 'update'
        ).length;
        nativeMarkdownExports.push({
          format: 'native_research_markdown',
          sourceFileName: entry.fileName,
          exportedAt: researchNative.exportedAt,
          declaredRecordCount: researchNative.declaredRecordCount,
          parsedRecordCount: researchNative.parsedRecordCount,
          countMismatch: researchNative.countMismatch,
          validRecordCount: validRecs,
          invalidRecordCount: invalidRecs,
          expectedDestinationCount: expectedDest,
          warnings: researchNative.warnings,
        });
        continue;
      }

      // 3. Generic single Markdown document
      bumpFormat('markdown');
      const parsedMd = parseMarkdownDocument(text, entry.fileName.replace(/\.(md|markdown)$/i, ''));
      const payload = makeBlankParsedPayload(1);
      payload.title = parsedMd.title || entry.fileName;
      payload.referenceType = 'document';
      payload.originalContent = parsedMd.bodyMarkdown;
      payload.notes = '';
      payload.sourceOriginKind = 'user_import';
      payload.warnings.push(...parsedMd.warnings);

      const metaTags = parsedMd.candidateMetadata.tags;
      if (Array.isArray(metaTags)) payload.tags = metaTags;
      else if (typeof metaTags === 'string') {
        payload.tags = metaTags.split(',').map((s) => s.trim()).filter(Boolean);
      }
      if (typeof parsedMd.candidateMetadata.category === 'string') {
        payload.category = parsedMd.candidateMetadata.category;
      }
      if (typeof parsedMd.candidateMetadata.folder === 'string') {
        payload.folderName = parsedMd.candidateMetadata.folder;
      } else if (typeof parsedMd.candidateMetadata.folderName === 'string') {
        payload.folderName = parsedMd.candidateMetadata.folderName;
      }
      if (typeof parsedMd.candidateMetadata.creator === 'string') {
        payload.creator = parsedMd.candidateMetadata.creator;
      }
      if (typeof parsedMd.candidateMetadata.author === 'string' && !payload.creator) {
        payload.creator = parsedMd.candidateMetadata.author;
      }
      if (typeof parsedMd.candidateMetadata.sourceUrl === 'string') {
        if (isSafeHttpUrl(parsedMd.candidateMetadata.sourceUrl)) {
          payload.sourceUrl = parsedMd.candidateMetadata.sourceUrl;
        } else {
          payload.warnings.push(
            `Ignored unsafe frontmatter sourceUrl "${parsedMd.candidateMetadata.sourceUrl}".`
          );
        }
      }
      pushCandidate({
        sourceFileName: entry.fileName,
        relativePath: entry.relativePath,
        sourceFormat: 'markdown',
        folderSegments: entry.folderSegments,
        payload,
      });
      continue;
    }

    if (kind === 'csv') {
      bumpFormat('csv');
      const csvReport = parseAndValidateCsv(text);
      warnings.push(...csvReport.warnings);

      for (const row of [...csvReport.validRows, ...csvReport.invalidRows].sort(
        (a, b) => a.rowIndex - b.rowIndex
      )) {
        const payload = makeBlankParsedPayload(row.rowIndex + 1);
        const m = row.mapped;
        payload.title = m.title || m.sourceUrl || `Row ${row.rowIndex + 2}`;
        payload.sourceUrl = m.sourceUrl || '';
        payload.creator = m.creator || '';
        payload.sourceName = m.sourceName || '';
        payload.publicationDate = m.publicationDate || '';
        payload.periodDescribed = m.periodDescribed || '';
        payload.regionContext = m.regionContext || '';
        payload.subject = m.subject || '';
        payload.category = m.category || '';
        payload.folderName = m.folderName || '';
        if (m.referenceType && VALID_REF_TYPES.has(m.referenceType as ReferenceType)) {
          payload.referenceType = m.referenceType as ReferenceType;
        } else {
          payload.referenceType = options.destination === 'research_library' ? 'article' : 'website';
        }
        payload.tags = m.tags ? m.tags.split(/[;,]/).map((s) => s.trim()).filter(Boolean) : [];
        payload.notes = m.notes || '';
        payload.originalContent = m.originalContent || '';
        if (m.copyrightStatus && VALID_COPYRIGHT.has(m.copyrightStatus as ReferenceCopyrightStatus)) {
          payload.copyrightStatus = m.copyrightStatus as ReferenceCopyrightStatus;
        }
        if (m.usagePermission && VALID_PERMISSION.has(m.usagePermission as ReferenceUsagePermission)) {
          payload.usagePermission = m.usagePermission as ReferenceUsagePermission;
        }
        if (m.commercialUse && VALID_COMMERCIAL.has(m.commercialUse as ReferenceCommercialUse)) {
          payload.commercialUse = m.commercialUse as ReferenceCommercialUse;
        }
        if (m.attribution && VALID_ATTRIBUTION.has(m.attribution as ReferenceAttributionRequirement)) {
          payload.attribution = m.attribution as ReferenceAttributionRequirement;
        }
        payload.rightsNotes = m.rightsNotes || '';
        payload.licenseDetails = m.licenseDetails || '';
        payload.attributionText = m.attributionText || '';
        if (row.extraFields && Object.keys(row.extraFields).length > 0) {
          const safeExtras: Record<string, string> = {};
          for (const [k, v] of Object.entries(row.extraFields)) {
            if (isQuarantinedUntrustedKey(k)) {
              payload.warnings.push(
                `Quarantined restricted CSV extra field "${k}" (excluded per Q3).`
              );
              continue;
            }
            safeExtras[k] = v;
          }
          if (Object.keys(safeExtras).length > 0) {
            payload.extraFields = safeExtras;
          }
        }
        payload.warnings.push(...row.warnings);

        if (row.errors.length > 0) {
          payload.isValid = false;
          payload.invalidReason = row.errors.map((e) => e.message).join(' ');
        }

        pushCandidate({
          sourceFileName: entry.fileName,
          relativePath: entry.relativePath,
          sourceFormat: 'csv',
          recordIndex: row.rowIndex + 1,
          folderSegments: entry.folderSegments,
          payload,
        });
      }
      continue;
    }

    if (kind === 'json') {
      const jsonRes = classifyAndParseJsonDataset(text);
      if (jsonRes.kind === 'native_backup') {
        bumpFormat('native_backup_json');
        nativeBackupDetected = {
          fileName: entry.fileName,
          kind: 'native_backup_json',
          backupVersion: jsonRes.backupVersion,
        };
        warnings.push(
          `"${entry.fileName}" is a native Messy Inspiration JSON backup (v${jsonRes.backupVersion ?? '?'}). Use Settings → Backup & Restore to restore full backups.`
        );
        continue;
      }

      bumpFormat('generic_json');
      warnings.push(...jsonRes.warnings);

      if (jsonRes.kind === 'invalid') {
        const payload = makeBlankParsedPayload(1);
        payload.title = entry.fileName;
        payload.isValid = false;
        payload.invalidReason = jsonRes.error || 'Invalid JSON dataset.';
        pushCandidate({
          sourceFileName: entry.fileName,
          relativePath: entry.relativePath,
          sourceFormat: 'generic_json',
          folderSegments: entry.folderSegments,
          payload,
        });
        continue;
      }

      for (const rec of jsonRes.validRecords) {
        const d = rec.data;
        const payload = makeBlankParsedPayload(rec.index + 1);
        const recWarnings = payload.warnings;
        recWarnings.push(...rec.warnings);

        const rawTitle =
          readSafeJsonString(d.title, 'title', recWarnings, MIGRATION_METADATA_LIMITS.maxShortStringLength) ||
          readSafeJsonString(d.name, 'name', recWarnings, MIGRATION_METADATA_LIMITS.maxShortStringLength);
        const rawUrl =
          readSafeJsonString(d.sourceUrl, 'sourceUrl', recWarnings, MIGRATION_METADATA_LIMITS.maxShortStringLength) ||
          readSafeJsonString(d.url, 'url', recWarnings, MIGRATION_METADATA_LIMITS.maxShortStringLength) ||
          readSafeJsonString(d.link, 'link', recWarnings, MIGRATION_METADATA_LIMITS.maxShortStringLength);

        payload.title = rawTitle || rawUrl || `Item ${rec.index + 1}`;
        payload.sourceUrl = rawUrl;
        payload.creator =
          readSafeJsonString(d.creator, 'creator', recWarnings, MIGRATION_METADATA_LIMITS.maxShortStringLength) ||
          readSafeJsonString(d.authorOrCreator, 'authorOrCreator', recWarnings, MIGRATION_METADATA_LIMITS.maxShortStringLength) ||
          readSafeJsonString(d.author, 'author', recWarnings, MIGRATION_METADATA_LIMITS.maxShortStringLength);
        payload.sourceName =
          readSafeJsonString(d.sourceName, 'sourceName', recWarnings, MIGRATION_METADATA_LIMITS.maxShortStringLength) ||
          readSafeJsonString(d.publisherOrPlatform, 'publisherOrPlatform', recWarnings, MIGRATION_METADATA_LIMITS.maxShortStringLength) ||
          readSafeJsonString(d.publisher, 'publisher', recWarnings, MIGRATION_METADATA_LIMITS.maxShortStringLength) ||
          readSafeJsonString(d.platform, 'platform', recWarnings, MIGRATION_METADATA_LIMITS.maxShortStringLength);
        payload.publicationDate =
          typeof d.publicationDate === 'number' && Number.isFinite(d.publicationDate)
            ? String(d.publicationDate)
            : readSafeJsonString(d.publicationDate, 'publicationDate', recWarnings, MIGRATION_METADATA_LIMITS.maxShortStringLength) ||
              (typeof d.date === 'number' && Number.isFinite(d.date)
                ? String(d.date)
                : readSafeJsonString(d.date, 'date', recWarnings, MIGRATION_METADATA_LIMITS.maxShortStringLength));
        payload.periodDescribed = readSafeJsonString(
          d.periodDescribed,
          'periodDescribed',
          recWarnings,
          MIGRATION_METADATA_LIMITS.maxShortStringLength
        );
        payload.regionContext = readSafeJsonString(
          d.regionContext,
          'regionContext',
          recWarnings,
          MIGRATION_METADATA_LIMITS.maxShortStringLength
        );
        payload.subject = readSafeJsonString(
          d.subject,
          'subject',
          recWarnings,
          MIGRATION_METADATA_LIMITS.maxShortStringLength
        );
        payload.category = readSafeJsonString(
          d.category,
          'category',
          recWarnings,
          MIGRATION_METADATA_LIMITS.maxShortStringLength
        );

        if (Array.isArray(d.folderPath)) {
          const safeSegs = sanitizeFolderPath(d.folderPath, recWarnings, 'genericJson.folderPath');
          if (safeSegs && safeSegs.length > 0) {
            payload.folderName = formatFolderHierarchyLabel(safeSegs);
          }
        } else if (d.folderPath !== undefined && d.folderPath !== null) {
          recWarnings.push('Ignored invalid folderPath (expected string array) in generic JSON import.');
        }
        if (!payload.folderName && d.folderName !== undefined) {
          payload.folderName = readSafeJsonString(
            d.folderName,
            'folderName',
            recWarnings,
            MIGRATION_METADATA_LIMITS.maxShortStringLength
          );
        }

        const rType = readSafeJsonString(
          d.referenceType ?? d.sourceType ?? d.type,
          'referenceType',
          recWarnings,
          64
        ) as ReferenceType;
        payload.referenceType = VALID_REF_TYPES.has(rType)
          ? rType
          : options.destination === 'research_library'
            ? 'article'
            : 'website';

        if (Array.isArray(d.tags)) {
          payload.tags = d.tags
            .filter((t): t is string => typeof t === 'string' && !t.includes('\0'))
            .map((t) => t.trim())
            .filter(Boolean);
        } else if (typeof d.tags === 'string') {
          payload.tags = d.tags
            .split(',')
            .map((t) => t.trim())
            .filter(Boolean);
        } else if (d.tags !== undefined && d.tags !== null) {
          recWarnings.push('Ignored invalid tags field in generic JSON import.');
        }

        payload.notes =
          readSafeJsonString(d.notes, 'notes', recWarnings) ||
          readSafeJsonString(d.userNotes, 'userNotes', recWarnings);
        payload.originalContent =
          readSafeJsonString(d.originalContent, 'originalContent', recWarnings) ||
          readSafeJsonString(d.content, 'content', recWarnings) ||
          readSafeJsonString(d.excerpt, 'excerpt', recWarnings) ||
          readSafeJsonString(d.description, 'description', recWarnings);

        // Rights & attribution metadata (Medium #4)
        const rawCopyright = readSafeJsonString(d.copyrightStatus, 'copyrightStatus', recWarnings, 64);
        if (rawCopyright) {
          if (VALID_COPYRIGHT.has(rawCopyright as ReferenceCopyrightStatus)) {
            payload.copyrightStatus = rawCopyright as ReferenceCopyrightStatus;
          } else {
            recWarnings.push(`Ignored invalid copyrightStatus "${rawCopyright}" in generic JSON import.`);
          }
        }
        const rawPermission = readSafeJsonString(d.usagePermission, 'usagePermission', recWarnings, 64);
        if (rawPermission) {
          if (VALID_PERMISSION.has(rawPermission as ReferenceUsagePermission)) {
            payload.usagePermission = rawPermission as ReferenceUsagePermission;
          } else {
            recWarnings.push(`Ignored invalid usagePermission "${rawPermission}" in generic JSON import.`);
          }
        }
        const rawCommercial = readSafeJsonString(d.commercialUse, 'commercialUse', recWarnings, 64);
        if (rawCommercial) {
          if (VALID_COMMERCIAL.has(rawCommercial as ReferenceCommercialUse)) {
            payload.commercialUse = rawCommercial as ReferenceCommercialUse;
          } else {
            recWarnings.push(`Ignored invalid commercialUse "${rawCommercial}" in generic JSON import.`);
          }
        }
        const rawAttribution = readSafeJsonString(d.attribution, 'attribution', recWarnings, 64);
        if (rawAttribution) {
          if (VALID_ATTRIBUTION.has(rawAttribution as ReferenceAttributionRequirement)) {
            payload.attribution = rawAttribution as ReferenceAttributionRequirement;
          } else {
            recWarnings.push(`Ignored invalid attribution "${rawAttribution}" in generic JSON import.`);
          }
        }
        payload.rightsNotes = readSafeJsonString(
          d.rightsNotes,
          'rightsNotes',
          recWarnings,
          MIGRATION_METADATA_LIMITS.maxLongStringLength
        );
        payload.licenseDetails = readSafeJsonString(
          d.licenseDetails,
          'licenseDetails',
          recWarnings,
          MIGRATION_METADATA_LIMITS.maxShortStringLength
        );
        payload.attributionText = readSafeJsonString(
          d.attributionText,
          'attributionText',
          recWarnings,
          MIGRATION_METADATA_LIMITS.maxShortStringLength
        );

        // Content hash validation (strict 64-char SHA-256 hex)
        const rawContentHash = readSafeJsonString(d.contentHash, 'contentHash', recWarnings, 128);
        if (rawContentHash) {
          if (SHA256_HEX_REGEX.test(rawContentHash)) {
            payload.contentHash = rawContentHash.toLowerCase();
          } else {
            recWarnings.push(
              `Ignored invalid contentHash "${rawContentHash.slice(0, 32)}" (expected 64-character hex SHA-256).`
            );
          }
        }

        // Preserve valid original timestamps verbatim (Q4)
        payload.dateAdded = readSafeJsonTimestamp(d.dateAdded, 'dateAdded', recWarnings);
        payload.updatedAt = readSafeJsonTimestamp(d.updatedAt, 'updatedAt', recWarnings);

        // Safe unrecognized user metadata -> migratedExtras.extraFields (Q2, with Q3 hard enforcement)
        const extraFields = extractSafeGenericJsonExtraFields(d, recWarnings);
        if (
          options.destination === 'research_library' &&
          payload.licenseDetails &&
          payload.rightsNotes &&
          payload.rightsNotes !== payload.licenseDetails
        ) {
          payload.extraFields = {
            ...(extraFields ?? {}),
            rightsNotes: payload.rightsNotes,
          };
        } else if (extraFields) {
          payload.extraFields = extraFields;
        }

        pushCandidate({
          sourceFileName: entry.fileName,
          relativePath: entry.relativePath,
          sourceFormat: 'generic_json',
          recordIndex: rec.index + 1,
          folderSegments: entry.folderSegments,
          payload,
        });
      }

      for (const bad of jsonRes.invalidRecords) {
        const payload = makeBlankParsedPayload(bad.index + 1);
        payload.title = `Record #${bad.index + 1}`;
        payload.isValid = false;
        payload.invalidReason = bad.reason;
        pushCandidate({
          sourceFileName: entry.fileName,
          relativePath: entry.relativePath,
          sourceFormat: 'generic_json',
          recordIndex: bad.index + 1,
          folderSegments: entry.folderSegments,
          payload,
        });
      }
      continue;
    }

    // Plain text document
    bumpFormat('text');
    const payload = makeBlankParsedPayload(1);
    payload.title = entry.fileName.replace(/\.txt$/i, '') || entry.fileName;
    payload.referenceType = 'document';
    payload.originalContent = text.trim();
    payload.notes = options.destination === 'source_reference_tracker' ? text.trim() : '';
    payload.sourceOriginKind = 'user_import';
    if (!text.trim()) {
      payload.isValid = false;
      payload.invalidReason = `Text file "${entry.fileName}" is empty.`;
    }
    pushCandidate({
      sourceFileName: entry.fileName,
      relativePath: entry.relativePath,
      sourceFormat: 'text',
      folderSegments: entry.folderSegments,
      payload,
    });
  }
  } finally {
    // Release temporary binary hash/buffer caches immediately after planning or cancellation
    batchBinaryHashMap.clear();
    stagedBinaryInfo.clear();
    stagedBinaryErrors.clear();
  }

  // Summarize folders
  const folderCounts = new Map<string, BulkImportFolderSummary>();
  for (const item of items) {
    if (!item.folderName) continue;
    const existingEntry = folderCounts.get(item.folderName);
    if (existingEntry) {
      existingEntry.count += 1;
    } else {
      folderCounts.set(item.folderName, {
        folderName: item.folderName,
        folderPath: item.folderPath ?? [],
        count: 1,
      });
    }
  }

  return {
    planId: `plan_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    createdAt: Date.now(),
    destination: options.destination,
    options: {
      duplicatePolicy,
      flattenFolders,
      concurrency,
      chunkSize,
      defaultFolderName: options.defaultFolderName,
      defaultCategory: options.defaultCategory,
      defaultTags: options.defaultTags,
    },
    detectedFormats,
    totalInputFiles: inputs.length,
    totalCandidateRecords: items.length,
    validCount: items.filter((i) => i.isValid).length,
    invalidCount: items.filter((i) => !i.isValid).length,
    duplicateCount: items.filter((i) => i.isDuplicate).length,
    createCount: items.filter((i) => i.expectedAction === 'create').length,
    updateCount: items.filter((i) => i.expectedAction === 'update').length,
    skipCount: items.filter((i) => i.expectedAction === 'skip').length,
    matchedExistingAttachmentCount: items.filter(
      (i) => i.attachmentStatus === 'matched_existing'
    ).length,
    matchedInBatchAttachmentCount: items.filter(
      (i) => i.attachmentStatus === 'matched_in_batch'
    ).length,
    newAttachmentCount: items.filter((i) => i.attachmentStatus === 'new_binary').length,
    missingAttachmentCount: items.filter((i) => i.attachmentStatus === 'missing').length,
    folderSummary: Array.from(folderCounts.values()).sort((a, b) =>
      a.folderName.localeCompare(b.folderName)
    ),
    nativeMarkdownExports,
    securityViolations,
    nativeBackupDetected,
    warnings,
    ...(sawGenericZip ? { zipBytesInflated: totalZipBytesInflated } : {}),
    items,
  };
}

// ---------------------------------------------------------------------------
// Unified ImportPlan Executor (Chunked Atomic Writes + Bounded Concurrency)
// ---------------------------------------------------------------------------

function isStorageQuotaError(err: unknown): boolean {
  if (!err || typeof err !== 'object') {
    return typeof err === 'string' && /quota/i.test(err);
  }
  const e = err as { name?: string; message?: string };
  return (
    e.name === 'QuotaExceededError' ||
    e.name === 'StorageQuotaError' ||
    /quota/i.test(String(e.message ?? ''))
  );
}

function removeCommittedEntries<T>(queue: T[], entries: T[]): void {
  if (entries.length === 0) return;
  const set = new Set(entries);
  for (let i = queue.length - 1; i >= 0; i--) {
    if (set.has(queue[i])) {
      queue.splice(i, 1);
    }
  }
}

interface PendingAssetEntry {
  asset: ReferenceAssetRecord;
  sourceFileName: string;
  recordIndex?: number;
  title: string;
}

interface PendingTrackerEntry {
  item: PlannedImportItem;
  record: SourceReferenceRecord;
  action: 'create' | 'update';
  reusedAsset: boolean;
}

interface PendingResearchEntry {
  item: PlannedImportItem;
  record: ResearchRecord;
  action: 'create' | 'update';
  reusedAsset: boolean;
}

export async function executeBulkImportPlan(params: {
  plan: BulkImportPlan;
  adapter: BulkImportStorageAdapter;
  signal?: AbortSignal;
  onProgress?: (snapshot: BulkImportProgressSnapshot) => void;
}): Promise<BulkImportExecutionResult> {
  const { plan, adapter, signal, onProgress } = params;

  // Medium #1: Service-layer security enforcement (never rely on UI checks alone)
  if (
    plan.destination !== 'source_reference_tracker' &&
    plan.destination !== 'research_library'
  ) {
    throw new Error(`Bulk import rejected: unsupported destination "${String(plan.destination)}".`);
  }
  if (plan.securityViolations && plan.securityViolations.length > 0) {
    const first = plan.securityViolations[0];
    const detail = first?.message || first?.code || 'security policy violation';
    throw new Error(
      `Bulk import blocked by service-layer security check: ${plan.securityViolations.length} violation(s) detected (${detail}).`
    );
  }
  for (const item of plan.items) {
    if (item.relativePath) {
      const pathCheck = validateArchiveEntryPath(
        item.relativePath,
        ZIP_SAFETY_LIMITS.maxFolderDepth
      );
      if (!pathCheck.ok) {
        throw new Error(
          `Bulk import blocked by service-layer security check: unsafe path "${item.relativePath}" (${pathCheck.reason}).`
        );
      }
    }
  }

  const existing = await adapter.readExisting();

  const existingTrackerMap = new Map(existing.sourceReferences.map((r) => [r.id, r]));
  const existingResearchMap = new Map(existing.researchRecords.map((r) => [r.id, r]));
  const freshDestHashToRecordId = new Map<string, string>();
  const freshDestUrlToRecordId = new Map<string, string>();
  if (plan.destination === 'source_reference_tracker') {
    for (const r of existing.sourceReferences) {
      if (r.isDeleted) continue;
      if (r.contentHash) freshDestHashToRecordId.set(r.contentHash.toLowerCase(), r.id);
      if (r.sourceUrl) freshDestUrlToRecordId.set(normalizeUrlForDedup(r.sourceUrl), r.id);
    }
  } else {
    for (const r of existing.researchRecords) {
      if (r.isDeleted) continue;
      if (r.contentHash) freshDestHashToRecordId.set(r.contentHash.toLowerCase(), r.id);
      if (r.sourceUrl) freshDestUrlToRecordId.set(normalizeUrlForDedup(r.sourceUrl), r.id);
    }
  }
  const knownAssetIds = new Set(existing.referenceAssets.map((a) => a.id));
  const preExistingAssetIds = new Set(existing.referenceAssets.map((a) => a.id));
  const failedAssetIds = new Set<string>();
  const committedNewAssetIds = new Set<string>();

  const createdTrackerRecords: SourceReferenceRecord[] = [];
  const createdResearchRecords: ResearchRecord[] = [];
  const updatedTrackerRecords: SourceReferenceRecord[] = [];
  const updatedResearchRecords: ResearchRecord[] = [];
  const errors: BulkImportErrorEntry[] = [];
  const warnings: string[] = [...plan.warnings];

  let createdAssetCount = 0;
  let reusedAssetCount = 0;
  let failedAssetCount = 0;
  let quotaExceeded = false;
  let fatalWriteStop = false;

  const progress: BulkImportProgressSnapshot = {
    total: plan.items.length,
    processed: 0,
    succeeded: 0,
    created: 0,
    updated: 0,
    skipped: 0,
    invalid: 0,
    failed: 0,
    currentLabel: '',
    status: 'importing',
  };

  const pendingAssets: PendingAssetEntry[] = [];
  const pendingTrackerWrites: PendingTrackerEntry[] = [];
  const pendingResearchWrites: PendingResearchEntry[] = [];

  const markItemFailed = (
    item: PlannedImportItem,
    reason: string,
    phase: BulkImportErrorEntry['phase'] = 'write'
  ) => {
    progress.failed += 1;
    progress.processed += 1;
    errors.push({
      sourceFileName: item.sourceFileName,
      recordIndex: item.recordIndex,
      title: item.title,
      phase,
      reason,
    });
  };

  const drainPendingAsFailed = (reason: string) => {
    if (pendingAssets.length > 0) {
      const assetsToFail = pendingAssets.splice(0, pendingAssets.length);
      for (const entry of assetsToFail) {
        failedAssetIds.add(entry.asset.id);
        failedAssetCount += 1;
        errors.push({
          sourceFileName: entry.sourceFileName,
          recordIndex: entry.recordIndex,
          title: entry.title,
          phase: 'write',
          reason: `Attachment "${entry.asset.fileName}" was not persisted: ${reason}`,
        });
      }
    }
    if (pendingTrackerWrites.length > 0) {
      const trkToFail = pendingTrackerWrites.splice(0, pendingTrackerWrites.length);
      for (const entry of trkToFail) {
        markItemFailed(entry.item, reason, 'write');
      }
    }
    if (pendingResearchWrites.length > 0) {
      const resToFail = pendingResearchWrites.splice(0, pendingResearchWrites.length);
      for (const entry of resToFail) {
        markItemFailed(entry.item, reason, 'write');
      }
    }
    onProgress?.({ ...progress });
  };

  const safeChunkSize = Math.max(1, plan.options.chunkSize || 50);

  const flushChunks = async (force = false) => {
    if (fatalWriteStop) {
      drainPendingAsFailed('Import halted after storage quota exhaustion.');
      return;
    }

    const threshold = force ? 1 : safeChunkSize;

    // 1. Flush pending assets FIRST (keep entries in queue until save resolves!)
    while (pendingAssets.length >= threshold || (force && pendingAssets.length > 0)) {
      const batchEntries = pendingAssets.slice(0, safeChunkSize);
      try {
        await adapter.saveReferenceAssetsBatch(batchEntries.map((e) => e.asset));
        removeCommittedEntries(pendingAssets, batchEntries);
        for (const entry of batchEntries) {
          if (!committedNewAssetIds.has(entry.asset.id)) {
            committedNewAssetIds.add(entry.asset.id);
            createdAssetCount += 1;
          }
        }
      } catch (err) {
        const reason = err instanceof Error ? err.message : String(err);
        const isQuota = isStorageQuotaError(err);
        removeCommittedEntries(pendingAssets, batchEntries);
        for (const entry of batchEntries) {
          failedAssetIds.add(entry.asset.id);
          failedAssetCount += 1;
          errors.push({
            sourceFileName: entry.sourceFileName,
            recordIndex: entry.recordIndex,
            title: entry.title,
            phase: 'write',
            reason: `Attachment "${entry.asset.fileName}" save failed: ${reason}`,
          });
        }
        warnings.push(
          `Attachment batch save failed for ${batchEntries.length} file(s): ${reason}`
        );
        if (isQuota) {
          quotaExceeded = true;
          fatalWriteStop = true;
          drainPendingAsFailed(`Storage quota exceeded: ${reason}`);
          return;
        }
        if (!force && pendingAssets.length < threshold) break;
      }
    }

    // 2. Flush pending Tracker records (only after assets succeeded or are excluded)
    while (
      pendingTrackerWrites.length >= threshold ||
      (force && pendingTrackerWrites.length > 0)
    ) {
      const batchEntries = pendingTrackerWrites.slice(0, safeChunkSize);
      const validEntries: PendingTrackerEntry[] = [];
      const blockedEntries: PendingTrackerEntry[] = [];

      for (const entry of batchEntries) {
        const refAssetId = entry.record.assetId;
        if (
          refAssetId &&
          failedAssetIds.has(refAssetId) &&
          !preExistingAssetIds.has(refAssetId)
        ) {
          blockedEntries.push(entry);
        } else {
          validEntries.push(entry);
        }
      }

      if (blockedEntries.length > 0) {
        removeCommittedEntries(pendingTrackerWrites, blockedEntries);
        for (const entry of blockedEntries) {
          markItemFailed(
            entry.item,
            'Attachment persistence failed; record was not saved with a broken attachment reference.',
            'write'
          );
        }
      }

      if (validEntries.length === 0) {
        onProgress?.({ ...progress });
        if (!force && pendingTrackerWrites.length < threshold) break;
        continue;
      }

      try {
        await adapter.saveSourceReferencesBatch(validEntries.map((e) => e.record));
        removeCommittedEntries(pendingTrackerWrites, validEntries);
        for (const entry of validEntries) {
          if (entry.action === 'update') {
            updatedTrackerRecords.push(entry.record);
            progress.updated += 1;
          } else {
            createdTrackerRecords.push(entry.record);
            progress.created += 1;
          }
          if (entry.reusedAsset) reusedAssetCount += 1;
          progress.succeeded += 1;
          progress.processed += 1;
        }
        onProgress?.({ ...progress });
      } catch (err) {
        const reason = err instanceof Error ? err.message : String(err);
        const isQuota = isStorageQuotaError(err);
        removeCommittedEntries(pendingTrackerWrites, validEntries);
        for (const entry of validEntries) {
          markItemFailed(
            entry.item,
            isQuota ? `Storage quota exceeded: ${reason}` : `Batch write failed: ${reason}`,
            'write'
          );
        }
        warnings.push(
          `Tracker batch write failed for ${validEntries.length} record(s): ${reason}`
        );
        onProgress?.({ ...progress });
        if (isQuota) {
          quotaExceeded = true;
          fatalWriteStop = true;
          drainPendingAsFailed(`Storage quota exceeded: ${reason}`);
          return;
        }
        if (!force && pendingTrackerWrites.length < threshold) break;
      }
    }

    // 3. Flush pending Research records (only after assets succeeded or are excluded)
    while (
      pendingResearchWrites.length >= threshold ||
      (force && pendingResearchWrites.length > 0)
    ) {
      const batchEntries = pendingResearchWrites.slice(0, safeChunkSize);
      const validEntries: PendingResearchEntry[] = [];
      const blockedEntries: PendingResearchEntry[] = [];

      for (const entry of batchEntries) {
        const refAssetId = entry.record.assetId;
        if (
          refAssetId &&
          failedAssetIds.has(refAssetId) &&
          !preExistingAssetIds.has(refAssetId)
        ) {
          blockedEntries.push(entry);
        } else {
          validEntries.push(entry);
        }
      }

      if (blockedEntries.length > 0) {
        removeCommittedEntries(pendingResearchWrites, blockedEntries);
        for (const entry of blockedEntries) {
          markItemFailed(
            entry.item,
            'Attachment persistence failed; record was not saved with a broken attachment reference.',
            'write'
          );
        }
      }

      if (validEntries.length === 0) {
        onProgress?.({ ...progress });
        if (!force && pendingResearchWrites.length < threshold) break;
        continue;
      }

      try {
        await adapter.saveResearchRecordsBatch(validEntries.map((e) => e.record));
        removeCommittedEntries(pendingResearchWrites, validEntries);
        for (const entry of validEntries) {
          if (entry.action === 'update') {
            updatedResearchRecords.push(entry.record);
            progress.updated += 1;
          } else {
            createdResearchRecords.push(entry.record);
            progress.created += 1;
          }
          if (entry.reusedAsset) reusedAssetCount += 1;
          progress.succeeded += 1;
          progress.processed += 1;
        }
        onProgress?.({ ...progress });
      } catch (err) {
        const reason = err instanceof Error ? err.message : String(err);
        const isQuota = isStorageQuotaError(err);
        removeCommittedEntries(pendingResearchWrites, validEntries);
        for (const entry of validEntries) {
          markItemFailed(
            entry.item,
            isQuota ? `Storage quota exceeded: ${reason}` : `Batch write failed: ${reason}`,
            'write'
          );
        }
        warnings.push(
          `Research batch write failed for ${validEntries.length} record(s): ${reason}`
        );
        onProgress?.({ ...progress });
        if (isQuota) {
          quotaExceeded = true;
          fatalWriteStop = true;
          drainPendingAsFailed(`Storage quota exceeded: ${reason}`);
          return;
        }
        if (!force && pendingResearchWrites.length < threshold) break;
      }
    }
  };

  const defaultTags = (plan.options.defaultTags ?? []).map((t) => t.trim()).filter(Boolean);
  const defaultCategory = (plan.options.defaultCategory ?? '').trim();

  // Bounded concurrency preparation queue (1..4 workers), serialized poison-free chunk flushes
  let nextIdx = 0;
  let flushChain = Promise.resolve();
  const scheduleFlush = (force = false) => {
    flushChain = flushChain
      .catch(() => undefined)
      .then(() => flushChunks(force));
    return flushChain;
  };

  const worker = async () => {
    while (true) {
      if (signal?.aborted || fatalWriteStop) {
        if (signal?.aborted) progress.status = 'cancelled';
        return;
      }
      const idx = nextIdx++;
      if (idx >= plan.items.length) return;
      const item = plan.items[idx];
      progress.currentLabel = item.title;

      try {
        if (!item.isValid || item.expectedAction === 'invalid') {
          progress.invalid += 1;
          progress.processed += 1;
          errors.push({
            sourceFileName: item.sourceFileName,
            recordIndex: item.recordIndex,
            title: item.title,
            phase: 'validate',
            reason: item.invalidReason || 'Record failed validation.',
          });
          onProgress?.({ ...progress });
          continue;
        }

        if (item.expectedAction === 'skip') {
          progress.skipped += 1;
          progress.processed += 1;
          onProgress?.({ ...progress });
          continue;
        }

        // Resolve shared asset (NEVER alters original bytes)
        let assetId = item.payload.matchedAssetId;
        let contentHash = item.payload.binaryHash || item.payload.contentHash || undefined;
        let fileSize = item.payload.binarySize;
        let reusedAsset = false;
        const binaryBlob = item.payload.binaryFile;

        if (binaryBlob) {
          const hash = contentHash || (await computeBlobSha256(binaryBlob)).toLowerCase();
          contentHash = hash;
          const candidateAssetId = `asset_${hash}`;
          if (knownAssetIds.has(candidateAssetId)) {
            assetId = candidateAssetId;
            reusedAsset = true;
          } else {
            knownAssetIds.add(candidateAssetId);
            const thumb = await createOptionalImageThumbnail(binaryBlob, 360);
            pendingAssets.push({
              asset: {
                id: candidateAssetId,
                hash,
                blob: binaryBlob,
                thumbnailBlob: thumb.thumbnailBlob,
                mimeType:
                  item.payload.binaryMimeType ||
                  binaryBlob.type ||
                  'application/octet-stream',
                fileName:
                  item.payload.binaryFileName || item.payload.localFileName || item.title,
                size: binaryBlob.size,
                width: thumb.width,
                height: thumb.height,
                createdAt: Date.now(),
              },
              sourceFileName: item.sourceFileName,
              recordIndex: item.recordIndex,
              title: item.title,
            });
            assetId = candidateAssetId;
            fileSize = binaryBlob.size;
          }
        } else if (assetId && knownAssetIds.has(assetId)) {
          reusedAsset = true;
        } else if (item.attachmentStatus === 'matched_existing' && assetId) {
          // C1: Asset existed during preview but is no longer present in fresh persisted state.
          warnings.push(
            `Skipped stale attachment reference for "${item.title}" because the asset is no longer present in local storage.`
          );
          assetId = undefined;
        } else if (item.attachmentStatus === 'missing') {
          assetId = undefined;
        }

        // C1: Reconcile post-preview conflicts against fresh persisted destination records
        let resolvedAction: 'create' | 'update' =
          item.expectedAction === 'update' ? 'update' : 'create';
        let targetDuplicateId = item.duplicateOfId;
        if (
          resolvedAction === 'create' &&
          !item.isDuplicate &&
          (plan.options.duplicatePolicy === 'skip' ||
            plan.options.duplicatePolicy === 'update_existing')
        ) {
          const freshHashKey = (contentHash || item.payload.contentHash || '').toLowerCase();
          const freshUrlKey = item.payload.sourceUrl
            ? normalizeUrlForDedup(item.payload.sourceUrl)
            : '';
          const freshMatchId =
            (freshHashKey ? freshDestHashToRecordId.get(freshHashKey) : undefined) ??
            (freshUrlKey ? freshDestUrlToRecordId.get(freshUrlKey) : undefined);
          if (freshMatchId) {
            if (plan.options.duplicatePolicy === 'skip') {
              warnings.push(
                `Skipped "${item.title}" because a matching record was persisted after preview.`
              );
              progress.skipped += 1;
              progress.processed += 1;
              onProgress?.({ ...progress });
              continue;
            }
            resolvedAction = 'update';
            targetDuplicateId = freshMatchId;
          }
        }

        const now = Date.now() + idx;
        const mergedTags = Array.from(new Set([...item.payload.tags, ...defaultTags]));
        const category = item.payload.category || defaultCategory;

        if (plan.destination === 'source_reference_tracker') {
          if (resolvedAction === 'update' && targetDuplicateId) {
            const prev = existingTrackerMap.get(targetDuplicateId);
            if (!prev || prev.isDeleted) {
              if (prev?.isDeleted) {
                warnings.push(
                  `Skipped updating "${item.title}" because the target record was moved to Trash after preview.`
                );
              }
              progress.skipped += 1;
              progress.processed += 1;
              onProgress?.({ ...progress });
              continue;
            }
            const extras = buildExtrasFromPayloadForTracker(item.payload);
            const updated: SourceReferenceRecord = {
              ...prev,
              title: item.payload.title || prev.title,
              sourceUrl: item.payload.sourceUrl || prev.sourceUrl,
              creator: item.payload.creator || prev.creator,
              publisherOrPlatform: item.payload.sourceName || prev.publisherOrPlatform,
              publicationDate: item.payload.publicationDate || prev.publicationDate,
              category: category || prev.category,
              folderPath: item.folderPath ?? prev.folderPath,
              folderName: item.folderName ?? prev.folderName,
              tags: Array.from(new Set([...prev.tags, ...mergedTags])),
              notes: prev.notes || item.payload.notes,
              assetId: assetId ?? prev.assetId,
              contentHash: contentHash ?? prev.contentHash,
              fileSize: fileSize ?? prev.fileSize,
              migratedExtras: extras ?? prev.migratedExtras,
              dateAdded: prev.dateAdded,
              updatedAt: now,
            };
            pendingTrackerWrites.push({
              item,
              record: updated,
              action: 'update',
              reusedAsset,
            });
          } else {
            const extras = buildExtrasFromPayloadForTracker(item.payload);
            const createdDateAdded = item.payload.dateAdded ?? now;
            const createdUpdatedAt = item.payload.updatedAt ?? item.payload.dateAdded ?? now;
            const created: SourceReferenceRecord = {
              id: `ref_${now}_${Math.random().toString(36).slice(2, 7)}`,
              title: item.payload.title || item.payload.localFileName || item.payload.sourceUrl,
              sourceUrl: item.payload.sourceUrl,
              creator: item.payload.creator,
              publisherOrPlatform: item.payload.sourceName,
              publicationDate: item.payload.publicationDate,
              dateAdded: createdDateAdded,
              updatedAt: createdUpdatedAt,
              category,
              folderPath: item.folderPath,
              folderName: item.folderName,
              referenceType: item.payload.referenceType,
              imageFileName: item.payload.binaryFileName || item.payload.localFileName || undefined,
              imageMimeType: item.payload.binaryMimeType || undefined,
              assetId,
              contentHash,
              fileSize,
              detachedFromFile: item.payload.detachedFromFile || undefined,
              notes: item.payload.notes,
              tags: mergedTags,
              copyrightStatus: item.payload.copyrightStatus,
              usagePermission: item.payload.usagePermission,
              commercialUse: item.payload.commercialUse,
              attribution: item.payload.attribution,
              rightsNotes: item.payload.rightsNotes,
              linkStatus: item.payload.linkStatus,
              migratedExtras: extras,
              linkedMessyItemIds: [],
              linkedCanvasIds: [],
            };
            pendingTrackerWrites.push({
              item,
              record: created,
              action: 'create',
              reusedAsset,
            });
          }
        } else {
          // Destination: AI Research Library (buddyAccess strictly all FALSE on new records!)
          if (resolvedAction === 'update' && targetDuplicateId) {
            const prev = existingResearchMap.get(targetDuplicateId);
            if (!prev || prev.isDeleted) {
              if (prev?.isDeleted) {
                warnings.push(
                  `Skipped updating "${item.title}" because the target record was moved to Trash after preview.`
                );
              }
              progress.skipped += 1;
              progress.processed += 1;
              onProgress?.({ ...progress });
              continue;
            }
            const extras = buildExtrasFromPayloadForResearch(item.payload);
            const updated: ResearchRecord = {
              ...prev,
              title: item.payload.title || prev.title,
              sourceUrl: item.payload.sourceUrl || prev.sourceUrl,
              sourceName: item.payload.sourceName || prev.sourceName,
              authorOrCreator: item.payload.creator || prev.authorOrCreator,
              publicationDate: item.payload.publicationDate || prev.publicationDate,
              periodDescribed: item.payload.periodDescribed || prev.periodDescribed,
              regionContext: item.payload.regionContext || prev.regionContext,
              subject: item.payload.subject || prev.subject,
              category: category || prev.category,
              folderPath: item.folderPath ?? prev.folderPath,
              folderName: item.folderName ?? prev.folderName,
              tags: Array.from(new Set([...prev.tags, ...mergedTags])),
              userNotes: prev.userNotes || item.payload.notes,
              originalContent: prev.originalContent || item.payload.originalContent,
              assetId: assetId ?? prev.assetId,
              contentHash: contentHash ?? prev.contentHash,
              attachmentSize: fileSize ?? prev.attachmentSize,
              migratedExtras: extras ?? prev.migratedExtras,
              // NEVER silently widen existing Buddy permissions on update
              buddyAccess: mergeResearchBuddyAccessNonWidening(
                prev.buddyAccess,
                undefined,
                warnings
              ),
              dateAdded: prev.dateAdded,
              updatedAt: now,
            };
            pendingResearchWrites.push({
              item,
              record: updated,
              action: 'update',
              reusedAsset,
            });
          } else {
            const extras = buildExtrasFromPayloadForResearch(item.payload);
            const created: ResearchRecord = {
              id: `res_${now}_${Math.random().toString(36).slice(2, 7)}`,
              title: item.payload.title || item.payload.localFileName || item.payload.sourceUrl,
              sourceUrl: item.payload.sourceUrl,
              sourceName: item.payload.sourceName,
              sourceType: item.payload.referenceType,
              publicationDate: item.payload.publicationDate,
              periodDescribed: item.payload.periodDescribed,
              authorOrCreator: item.payload.creator,
              regionContext: item.payload.regionContext,
              subject: item.payload.subject,
              category,
              folderPath: item.folderPath,
              folderName: item.folderName,
              tags: mergedTags,
              userNotes: item.payload.notes,
              originalContent: item.payload.originalContent,
              sourceOriginKind: 'user_import',
              attachmentFileName:
                item.payload.binaryFileName || item.payload.localFileName || undefined,
              attachmentMimeType: item.payload.binaryMimeType || undefined,
              attachmentSize: fileSize,
              assetId,
              contentHash,
              copyrightStatus: item.payload.copyrightStatus,
              licenseDetails: item.payload.licenseDetails || item.payload.rightsNotes,
              attributionText: item.payload.attributionText,
              usagePermission: item.payload.usagePermission,
              verificationStatus: 'unverified',
              evidenceStrength: 'unverified',
              relatedRecordIds: [],
              linkedMessyItemIds: [],
              linkedCanvasIds: [],
              buddyAccess: createDefaultResearchBuddyAccess(),
              migratedExtras: extras,
              dateAdded: item.payload.dateAdded ?? now,
              updatedAt: item.payload.updatedAt ?? item.payload.dateAdded ?? now,
            };
            pendingResearchWrites.push({
              item,
              record: created,
              action: 'create',
              reusedAsset,
            });
          }
        }

        if (
          pendingAssets.length >= safeChunkSize ||
          pendingTrackerWrites.length >= safeChunkSize ||
          pendingResearchWrites.length >= safeChunkSize
        ) {
          await scheduleFlush(false);
        }
      } catch (err) {
        const reason = err instanceof Error ? err.message : String(err);
        markItemFailed(item, reason, 'write');
        onProgress?.({ ...progress });
      }
    }
  };

  await Promise.all(
    Array.from({ length: Math.max(1, plan.options.concurrency || 1) }, () => worker())
  );

  // Flush any remaining queued writes safely
  await scheduleFlush(true);

  if (fatalWriteStop && progress.processed < progress.total) {
    warnings.push(
      `Import stopped early due to storage quota exhaustion (${progress.total - progress.processed} record(s) were not attempted).`
    );
  }

  let finalStatus: BulkImportExecutionResult['status'];
  if (signal?.aborted) {
    finalStatus = 'cancelled';
  } else if (progress.failed > 0 && progress.succeeded === 0) {
    finalStatus = 'failed';
  } else if (progress.failed > 0 || fatalWriteStop) {
    finalStatus = 'partial';
  } else {
    finalStatus = 'completed';
  }

  progress.status = finalStatus;
  if (finalStatus !== 'cancelled') {
    progress.currentLabel = '';
  }
  onProgress?.({ ...progress });

  return {
    status: finalStatus,
    total: progress.total,
    processed: progress.processed,
    succeeded: progress.succeeded,
    created: progress.created,
    updated: progress.updated,
    skipped: progress.skipped,
    invalid: progress.invalid,
    failed: progress.failed,
    createdTrackerRecords,
    createdResearchRecords,
    updatedTrackerRecords,
    updatedResearchRecords,
    createdAssetCount,
    reusedAssetCount,
    failedAssetCount,
    quotaExceeded: quotaExceeded || undefined,
    errors,
    warnings,
    nativeMarkdownExports: plan.nativeMarkdownExports,
  };
}

// ---------------------------------------------------------------------------
// Exportable Error Report Helpers (Phase 4 UI)
// ---------------------------------------------------------------------------

function escapeCsvCell(val: string): string {
  if (/[",\r\n]/.test(val)) {
    return `"${val.replace(/"/g, '""')}"`;
  }
  return val;
}

export function formatBulkImportErrorReportCsv(
  result: BulkImportExecutionResult
): string {
  const header = ['sourceFileName', 'recordIndex', 'title', 'phase', 'reason'];
  const lines = [header.join(',')];
  for (const err of result.errors) {
    lines.push(
      [
        escapeCsvCell(err.sourceFileName),
        err.recordIndex !== undefined ? String(err.recordIndex) : '',
        escapeCsvCell(err.title ?? ''),
        escapeCsvCell(err.phase),
        escapeCsvCell(err.reason),
      ].join(',')
    );
  }
  return lines.join('\n') + '\n';
}

export function formatBulkImportErrorReportJson(
  result: BulkImportExecutionResult
): string {
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      status: result.status,
      counts: {
        total: result.total,
        processed: result.processed,
        succeeded: result.succeeded,
        created: result.created,
        updated: result.updated,
        skipped: result.skipped,
        invalid: result.invalid,
        failed: result.failed,
      },
      nativeMarkdownExports: result.nativeMarkdownExports,
      errors: result.errors,
      warnings: result.warnings,
    },
    null,
    2
  );
}
