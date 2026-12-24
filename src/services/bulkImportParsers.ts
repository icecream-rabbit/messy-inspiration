import JSZip from 'jszip';

// ---------------------------------------------------------------------------
// Constants & Limits (Q6 & Q7)
// ---------------------------------------------------------------------------

export const ZIP_SAFETY_LIMITS = {
  maxEntries: 5_000,
  maxFileUncompressedBytes: 100 * 1024 * 1024, // 100 MB
  maxTotalUncompressedBytes: 1 * 1024 * 1024 * 1024, // 1 GB
  maxCompressionRatio: 100, // 100:1
  maxFolderDepth: 12,
} as const;

export interface ZipSafetyLimits {
  maxEntries: number;
  maxFileUncompressedBytes: number;
  maxTotalUncompressedBytes: number;
  maxCompressionRatio: number;
  maxFolderDepth: number;
}

export const NATIVE_BACKUP_APP_NAME = 'Messy Inspiration' as const;
export const NATIVE_BACKUP_SCHEMA_ID = 'messy-inspiration-backup' as const;
export const MAX_SUPPORTED_BACKUP_VERSION = 7;

const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * Keys that untrusted generic JSON or Markdown frontmatter must NEVER inject
 * into imported records (prevents bypassing opt-in AI permissions, faking AI
 * evaluations, or overwriting provenance/verification state).
 */
export const UNTRUSTED_QUARANTINED_KEYS: ReadonlySet<string> = new Set([
  'id',
  'assetId',
  'isDeleted',
  'deletedAt',
  'createdInMode',
  'migratedInMode',
  'overwriteSnapshot',
  'sourceOriginKind',
  'linkedMessyItemIds',
  'linkedCanvasIds',
  'relatedRecordIds',
  'buddyAccess',
  'buddyOverrides',
  'buddyPermissions',
  'buddy_access',
  'buddy_overrides',
  'buddy_permissions',
  'verificationStatus',
  'evidenceStrength',
  'aiEvaluation',
  'aiCopyrightAssessment',
  'ai_evaluation',
  'ai_copyright_assessment',
  'migrationProvenance',
  'migratedExtras',
  'linkedSourceReferenceId',
  'linkedResearchRecordId',
]);

/**
 * Normalizes a key (strips underscores/hyphens and lowercases) to catch
 * casing or delimiter variations of forbidden AI, permission, and internal
 * system fields inside untrusted JSON/Markdown inputs.
 */
const NORMALIZED_QUARANTINED_KEYS: ReadonlySet<string> = new Set(
  Array.from(UNTRUSTED_QUARANTINED_KEYS).map((k) => k.toLowerCase().replace(/[-_]/g, ''))
);

export function isQuarantinedUntrustedKey(key: string): boolean {
  if (DANGEROUS_KEYS.has(key) || UNTRUSTED_QUARANTINED_KEYS.has(key)) return true;
  const normalized = key.toLowerCase().replace(/[-_]/g, '');
  if (NORMALIZED_QUARANTINED_KEYS.has(normalized)) return true;
  if (normalized.startsWith('aievaluation') || normalized.startsWith('aicopyright')) {
    return true;
  }
  if (
    normalized.startsWith('buddyaccess') ||
    normalized.startsWith('buddyoverride') ||
    normalized.startsWith('buddypermission')
  ) {
    return true;
  }
  return false;
}

const IMAGE_EXTENSIONS = new Set([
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

// ---------------------------------------------------------------------------
// Shared Sanitization & Path Helpers
// ---------------------------------------------------------------------------

export function sanitizeUntrustedObject<T>(value: T): T {
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeUntrustedObject(item)) as unknown as T;
  }
  const clean: Record<string, unknown> = {};
  for (const key of Object.keys(value as Record<string, unknown>)) {
    if (DANGEROUS_KEYS.has(key)) continue;
    clean[key] = sanitizeUntrustedObject((value as Record<string, unknown>)[key]);
  }
  return clean as T;
}

export function isSafeHttpUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function formatFolderHierarchyLabel(segments: string[]): string {
  return segments.filter(Boolean).join(' / ');
}

/**
 * Unified folder hierarchy policy shared by both Bulk Import and Workspace Migration.
 *
 * Non-destructive flattening semantics (Batch B-Fix 1):
 * - When `flattenFolders` is `false` (default, Q5/Q6): preserve the complete
 *   relative hierarchy in `folderPath` and display the full path in `folderName`.
 * - When `flattenFolders` is `true`: display only the leaf folder segment in
 *   `folderName` for flat-folder UI compatibility, while ALWAYS preserving the
 *   complete original hierarchy in `folderPath` so parent folder names are never
 *   discarded and remain recoverable on re-migration or restore.
 * - Root-level or empty folder lists return `{ folderPath: undefined,
 *   folderName: undefined }`.
 * - Legacy flat records (single segment, e.g. `Studies`) keep `Studies` in both
 *   `folderPath: ['Studies']` and `folderName: 'Studies'`.
 */
export function applyFolderHierarchyPolicy(
  segments: string[] | undefined,
  flattenFolders: boolean
): { folderPath?: string[]; folderName?: string } {
  const clean = (segments ?? []).map((s) => s.trim()).filter(Boolean);
  if (clean.length === 0) {
    return { folderPath: undefined, folderName: undefined };
  }
  if (flattenFolders) {
    return {
      folderPath: clean,
      folderName: clean[clean.length - 1],
    };
  }
  return {
    folderPath: clean,
    folderName: formatFolderHierarchyLabel(clean),
  };
}

export type ArchivePathValidationResult =
  | {
      ok: true;
      normalizedPath: string;
      isDirectory: boolean;
      segments: string[];
      folderPath: string[];
      folderName: string;
      fileName: string;
    }
  | {
      ok: false;
      reason:
        | 'empty_path'
        | 'null_byte'
        | 'control_char'
        | 'backslash'
        | 'absolute_path'
        | 'drive_prefix'
        | 'path_traversal'
        | 'depth_exceeded';
      message: string;
    };

/**
 * Validates a relative ZIP/folder entry path before extraction.
 * Rejects path traversal, absolute paths, drive prefixes, backslashes,
 * null bytes, and control characters. Never silently rewrites unsafe paths.
 */
export function validateArchiveEntryPath(
  rawPath: string,
  maxDepth: number = ZIP_SAFETY_LIMITS.maxFolderDepth
): ArchivePathValidationResult {
  if (!rawPath || rawPath.trim().length === 0) {
    return { ok: false, reason: 'empty_path', message: 'Archive entry path is empty.' };
  }
  if (rawPath.includes('\0')) {
    return {
      ok: false,
      reason: 'null_byte',
      message: 'Archive entry path contains a forbidden null byte.',
    };
  }
  // eslint-disable-next-line no-control-regex
  if (/[\x01-\x1f\x7f]/.test(rawPath)) {
    return {
      ok: false,
      reason: 'control_char',
      message: `Archive entry "${rawPath}" contains forbidden control characters.`,
    };
  }
  if (rawPath.includes('\\')) {
    return {
      ok: false,
      reason: 'backslash',
      message: `Archive entry "${rawPath}" contains forbidden backslash separators.`,
    };
  }
  if (rawPath.startsWith('/')) {
    return {
      ok: false,
      reason: 'absolute_path',
      message: `Archive entry "${rawPath}" uses a forbidden absolute path.`,
    };
  }
  if (/^[a-zA-Z]:/.test(rawPath)) {
    return {
      ok: false,
      reason: 'drive_prefix',
      message: `Archive entry "${rawPath}" uses a forbidden Windows drive prefix.`,
    };
  }

  const isDirectory = rawPath.endsWith('/');
  const trimmed = isDirectory ? rawPath.replace(/\/+$/, '') : rawPath;
  const rawSegments = trimmed.split('/');
  const segments: string[] = [];

  for (const seg of rawSegments) {
    if (seg === '' || seg === '.') {
      continue;
    }
    if (seg === '..') {
      return {
        ok: false,
        reason: 'path_traversal',
        message: `Archive entry "${rawPath}" attempts path traversal ("..").`,
      };
    }
    segments.push(seg);
  }

  if (segments.length === 0) {
    return { ok: false, reason: 'empty_path', message: 'Archive entry path resolves to empty.' };
  }

  const folderPath = isDirectory ? segments : segments.slice(0, -1);
  if (folderPath.length > maxDepth) {
    return {
      ok: false,
      reason: 'depth_exceeded',
      message: `Archive entry "${rawPath}" exceeds maximum folder depth (${maxDepth}).`,
    };
  }

  const fileName = isDirectory ? '' : segments[segments.length - 1];
  return {
    ok: true,
    normalizedPath: isDirectory ? `${segments.join('/')}/` : segments.join('/'),
    isDirectory,
    segments,
    folderPath,
    folderName: formatFolderHierarchyLabel(folderPath),
    fileName,
  };
}

export type BulkImportEntryKind =
  | 'image'
  | 'pdf'
  | 'markdown'
  | 'csv'
  | 'json'
  | 'text'
  | 'unsupported';

export function classifyImportFileKind(fileName: string, mimeType = ''): BulkImportEntryKind {
  const mime = mimeType.toLowerCase();
  const ext = fileName.split('.').pop()?.toLowerCase() ?? '';
  if (mime.startsWith('image/') || IMAGE_EXTENSIONS.has(ext)) return 'image';
  if (mime === 'application/pdf' || ext === 'pdf') return 'pdf';
  if (mime === 'text/markdown' || ext === 'md' || ext === 'markdown') return 'markdown';
  if (mime === 'text/csv' || ext === 'csv') return 'csv';
  if (mime === 'application/json' || ext === 'json') return 'json';
  if (mime === 'text/plain' || ext === 'txt') return 'text';
  return 'unsupported';
}

// ---------------------------------------------------------------------------
// 1. RFC 4180 Multiline-Safe CSV Parser, Column Detection & Validation
// ---------------------------------------------------------------------------

export interface CsvParseError {
  rowNumber: number; // 1-indexed logical line/record number
  code: 'unclosed_quote' | 'column_count_mismatch' | 'missing_identity' | 'invalid_url';
  message: string;
}

export interface CsvParseResult {
  headers: string[];
  rows: string[][];
  warnings: string[];
  errors: CsvParseError[];
}

/**
 * RFC 4180-compatible CSV parser supporting quoted multiline fields, escaped
 * double quotes (""), CRLF/LF/CR line endings, UTF-8 BOM, and trailing empty cells.
 */
export function parseCsvTable(rawText: string): CsvParseResult {
  const errors: CsvParseError[] = [];
  const warnings: string[] = [];

  if (!rawText) {
    return { headers: [], rows: [], warnings, errors };
  }

  // Strip optional UTF-8 BOM
  const text = rawText.charCodeAt(0) === 0xfeff ? rawText.slice(1) : rawText;

  const allRows: Array<{ cells: string[]; startLine: number }> = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  let fieldStartedQuoted = false;
  let lineNumber = 1;
  let rowStartLine = 1;

  const pushField = () => {
    row.push(fieldStartedQuoted ? field : field.trim());
    field = '';
    fieldStartedQuoted = false;
  };

  const pushRow = () => {
    pushField();
    // Skip purely empty trailing/blank lines outside quotes
    const isBlank = row.length === 1 && row[0] === '';
    if (!isBlank) {
      allRows.push({ cells: row, startLine: rowStartLine });
    }
    row = [];
  };

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        if (ch === '\r') {
          if (text[i + 1] === '\n') i += 1;
          field += '\n';
          lineNumber += 1;
        } else if (ch === '\n') {
          field += '\n';
          lineNumber += 1;
        } else {
          field += ch;
        }
      }
      continue;
    }

    if (ch === '"') {
      if (field.trim().length === 0) {
        field = '';
        inQuotes = true;
        fieldStartedQuoted = true;
      } else {
        // Non-standard bare quote inside unquoted field: keep literal and warn once
        field += ch;
      }
    } else if (ch === ',') {
      pushField();
    } else if (ch === '\r') {
      pushRow();
      if (text[i + 1] === '\n') i += 1;
      lineNumber += 1;
      rowStartLine = lineNumber;
    } else if (ch === '\n') {
      pushRow();
      lineNumber += 1;
      rowStartLine = lineNumber;
    } else {
      field += ch;
    }
  }

  if (inQuotes) {
    errors.push({
      rowNumber: rowStartLine,
      code: 'unclosed_quote',
      message: `Unclosed quoted field starting near line ${rowStartLine}.`,
    });
  }

  if (field.length > 0 || row.length > 0 || fieldStartedQuoted) {
    pushRow();
  }

  if (allRows.length === 0) {
    return { headers: [], rows: [], warnings, errors };
  }

  const headers = allRows[0].cells.map((h) => h.trim());
  const dataRows: string[][] = [];

  for (let i = 1; i < allRows.length; i++) {
    const entry = allRows[i];
    if (entry.cells.length !== headers.length) {
      warnings.push(
        `Row ${i + 1} (line ${entry.startLine}) has ${entry.cells.length} columns; expected ${headers.length}.`
      );
      errors.push({
        rowNumber: entry.startLine,
        code: 'column_count_mismatch',
        message: `Row has ${entry.cells.length} columns; expected ${headers.length}.`,
      });
    }
    dataRows.push(entry.cells);
  }

  return { headers, rows: dataRows, warnings, errors };
}

export type CsvMappableField =
  | 'title'
  | 'sourceUrl'
  | 'creator'
  | 'sourceName'
  | 'publicationDate'
  | 'periodDescribed'
  | 'regionContext'
  | 'subject'
  | 'category'
  | 'folderName'
  | 'referenceType'
  | 'tags'
  | 'notes'
  | 'originalContent'
  | 'copyrightStatus'
  | 'usagePermission'
  | 'commercialUse'
  | 'attribution'
  | 'rightsNotes'
  | 'licenseDetails'
  | 'attributionText';

const CSV_HEADER_PATTERNS: ReadonlyArray<[CsvMappableField, readonly string[]]> = [
  ['sourceUrl', ['sourceurl', 'source_url', 'url', 'link', 'href', 'web_url', 'page_url']],
  ['title', ['title', 'name', 'heading', 'record_title', 'source_title']],
  ['creator', ['authororcreator', 'author_or_creator', 'creator', 'author', 'artist']],
  ['sourceName', ['publisherorplatform', 'publisher_or_platform', 'sourcename', 'source_name', 'publisher', 'platform', 'website', 'source']],
  ['publicationDate', ['publicationdate', 'publication_date', 'pubdate', 'pub_date', 'date', 'published_date', 'published']],
  ['periodDescribed', ['perioddescribed', 'period_described', 'period', 'era']],
  ['regionContext', ['regioncontext', 'region_context', 'region', 'location']],
  ['subject', ['subject', 'topic']],
  ['category', ['category', 'group']],
  ['folderName', ['foldername', 'folder_name', 'folder', 'collection', 'path', 'folder_path']],
  ['referenceType', ['referencetype', 'reference_type', 'sourcetype', 'source_type', 'type']],
  ['tags', ['tags', 'tag', 'keywords']],
  ['notes', ['usernotes', 'user_notes', 'notes', 'note', 'comment', 'comments']],
  ['originalContent', ['originalcontent', 'original_content', 'content', 'excerpt', 'description', 'body']],
  ['copyrightStatus', ['copyrightstatus', 'copyright_status', 'copyright']],
  ['usagePermission', ['usagepermission', 'usage_permission', 'permission', 'usage']],
  ['commercialUse', ['commercialuse', 'commercial_use', 'commercial']],
  ['attribution', ['attributionrequirement', 'attribution_requirement', 'attribution_required', 'attribution_req']],
  ['rightsNotes', ['rightsnotes', 'rights_notes']],
  ['licenseDetails', ['licensedetails', 'license_details', 'license', 'licence']],
  ['attributionText', ['attributiontext', 'attribution_text', 'attribution', 'credit']],
];

function normalizeCsvHeaderToken(raw: string): { underscored: string; compact: string } {
  const cleaned = raw
    .replace(/^\uFEFF/, '')
    .trim()
    .toLowerCase()
    .replace(/[\s\-/.]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '');
  return {
    underscored: cleaned,
    compact: cleaned.replace(/_/g, ''),
  };
}

const CSV_ALIAS_LOOKUP: ReadonlyMap<string, CsvMappableField> = (() => {
  const map = new Map<string, CsvMappableField>();
  for (const [field, aliases] of CSV_HEADER_PATTERNS) {
    for (const alias of aliases) {
      const { underscored, compact } = normalizeCsvHeaderToken(alias);
      if (underscored) map.set(underscored, field);
      if (compact) map.set(compact, field);
    }
  }
  return map;
})();

export interface CsvAmbiguousColumn {
  field: CsvMappableField;
  headers: string[];
  columnIndices: number[];
  chosenIndex: number;
  reason: string;
}

export interface CsvColumnMappingDiagnostics {
  mapping: Partial<Record<CsvMappableField, number>>;
  ambiguousColumns: CsvAmbiguousColumn[];
  unmappedColumns: Array<{ index: number; header: string }>;
  warnings: string[];
}

/**
 * Matches CSV headers strictly via normalized exact alias equality (never broad
 * substring matching) and reports ambiguous duplicate field matches plus any
 * unmapped columns so unknown fields can be preserved safely as extraFields.
 */
export function detectCsvColumnMappingWithDiagnostics(
  headers: string[]
): CsvColumnMappingDiagnostics {
  const mapping: Partial<Record<CsvMappableField, number>> = {};
  const ambiguousColumns: CsvAmbiguousColumn[] = [];
  const warnings: string[] = [];
  const fieldMatches = new Map<CsvMappableField, number[]>();

  for (let idx = 0; idx < headers.length; idx++) {
    const { underscored, compact } = normalizeCsvHeaderToken(headers[idx]);
    if (!underscored && !compact) continue;
    const matchedField =
      CSV_ALIAS_LOOKUP.get(underscored) ?? CSV_ALIAS_LOOKUP.get(compact);
    if (!matchedField) continue;
    const list = fieldMatches.get(matchedField);
    if (list) {
      list.push(idx);
    } else {
      fieldMatches.set(matchedField, [idx]);
    }
  }

  const usedCols = new Set<number>();
  for (const [field] of CSV_HEADER_PATTERNS) {
    const indices = fieldMatches.get(field);
    if (!indices || indices.length === 0) continue;
    const chosen = indices[0];
    mapping[field] = chosen;
    usedCols.add(chosen);
    if (indices.length > 1) {
      const matchedHeaders = indices.map((i) => headers[i]);
      const reason = `Multiple CSV columns (${matchedHeaders
        .map((h) => `"${h}"`)
        .join(', ')}) match field "${field}". Using "${headers[chosen]}" and preserving other column(s) as extra fields.`;
      ambiguousColumns.push({
        field,
        headers: matchedHeaders,
        columnIndices: indices,
        chosenIndex: chosen,
        reason,
      });
      warnings.push(reason);
    }
  }

  const unmappedColumns: Array<{ index: number; header: string }> = [];
  for (let idx = 0; idx < headers.length; idx++) {
    if (usedCols.has(idx)) continue;
    const rawHeader = headers[idx].replace(/^\uFEFF/, '').trim();
    if (!rawHeader) continue;
    unmappedColumns.push({ index: idx, header: rawHeader });
  }

  return {
    mapping,
    ambiguousColumns,
    unmappedColumns,
    warnings,
  };
}

/**
 * Suggests a column-index mapping from CSV headers to supported record fields.
 */
export function detectCsvColumnMapping(
  headers: string[]
): Partial<Record<CsvMappableField, number>> {
  return detectCsvColumnMappingWithDiagnostics(headers).mapping;
}

export interface ValidatedCsvRow {
  rowIndex: number; // 0-indexed data row
  mapped: Partial<Record<CsvMappableField, string>>;
  extraFields?: Record<string, string>;
  rawCells: string[];
  errors: CsvParseError[];
  warnings: string[];
}

export interface CsvValidationReport {
  headers: string[];
  suggestedMapping: Partial<Record<CsvMappableField, number>>;
  ambiguousColumns?: CsvAmbiguousColumn[];
  unmappedHeaders?: string[];
  validRows: ValidatedCsvRow[];
  invalidRows: ValidatedCsvRow[];
  parseErrors: CsvParseError[];
  warnings: string[];
  totalDataRows: number;
}

const MAX_CSV_EXTRA_FIELD_LENGTH = 8_000;

/**
 * Validates parsed CSV rows using either auto-detected or user-supplied column mapping.
 * Preserves valid rows and safe unmapped columns (enforcing Q3 quarantine).
 */
export function parseAndValidateCsv(
  rawText: string,
  customMapping?: Partial<Record<CsvMappableField, number>>
): CsvValidationReport {
  const parsed = parseCsvTable(rawText);
  const diagnostics = customMapping
    ? null
    : detectCsvColumnMappingWithDiagnostics(parsed.headers);
  const suggestedMapping = customMapping ?? diagnostics!.mapping;
  const validRows: ValidatedCsvRow[] = [];
  const invalidRows: ValidatedCsvRow[] = [];
  const warnings = [...parsed.warnings, ...(diagnostics?.warnings ?? [])];

  const mappedColIndices = new Set<number>();
  for (const field of Object.keys(suggestedMapping) as CsvMappableField[]) {
    const idx = suggestedMapping[field];
    if (typeof idx === 'number' && idx >= 0) mappedColIndices.add(idx);
  }

  // Classify unmapped columns once (quarantine forbidden AI/permission/system keys per Q3)
  const safeExtraCols: Array<{ index: number; header: string }> = [];
  const unmappedHeaders: string[] = [];
  for (let idx = 0; idx < parsed.headers.length; idx++) {
    if (mappedColIndices.has(idx)) continue;
    const header = parsed.headers[idx].replace(/^\uFEFF/, '').trim();
    if (!header) continue;
    unmappedHeaders.push(header);
    const { underscored } = normalizeCsvHeaderToken(header);
    if (
      isQuarantinedUntrustedKey(header) ||
      (underscored && isQuarantinedUntrustedKey(underscored))
    ) {
      warnings.push(
        `Quarantined restricted CSV column "${header}" (excluded per Q3 privacy & permission rules).`
      );
      continue;
    }
    safeExtraCols.push({ index: idx, header });
  }

  const getCell = (cells: string[], colIdx: number | undefined): string => {
    if (colIdx === undefined || colIdx < 0 || colIdx >= cells.length) return '';
    return cells[colIdx].trim();
  };

  for (let i = 0; i < parsed.rows.length; i++) {
    const rawCells = parsed.rows[i];
    const rowNumber = i + 2; // 1-indexed including header
    const mapped: Partial<Record<CsvMappableField, string>> = {};
    const extraFields: Record<string, string> = {};
    const rowErrors: CsvParseError[] = [];
    const rowWarnings: string[] = [];

    for (const field of Object.keys(suggestedMapping) as CsvMappableField[]) {
      const value = getCell(rawCells, suggestedMapping[field]);
      if (value) mapped[field] = value;
    }

    for (const col of safeExtraCols) {
      const value = getCell(rawCells, col.index);
      if (!value) continue;
      if (value.includes('\0')) {
        rowWarnings.push(
          `Row ${rowNumber}: ignored value containing null byte in column "${col.header}".`
        );
        continue;
      }
      if (value.length > MAX_CSV_EXTRA_FIELD_LENGTH) {
        extraFields[col.header] = value.slice(0, MAX_CSV_EXTRA_FIELD_LENGTH);
        rowWarnings.push(
          `Row ${rowNumber}: truncated oversized value in column "${col.header}" to ${MAX_CSV_EXTRA_FIELD_LENGTH} characters.`
        );
      } else {
        extraFields[col.header] = value;
      }
    }

    if (rawCells.length !== parsed.headers.length) {
      rowWarnings.push(
        `Row ${rowNumber} has ${rawCells.length} columns (expected ${parsed.headers.length}).`
      );
    }

    if (!mapped.title && !mapped.sourceUrl) {
      rowErrors.push({
        rowNumber,
        code: 'missing_identity',
        message: `Row ${rowNumber} is missing both a title and a source URL.`,
      });
    }

    if (mapped.sourceUrl && !isSafeHttpUrl(mapped.sourceUrl)) {
      rowErrors.push({
        rowNumber,
        code: 'invalid_url',
        message: `Row ${rowNumber} has an invalid or unsupported URL scheme: "${mapped.sourceUrl}".`,
      });
    }

    const entry: ValidatedCsvRow = {
      rowIndex: i,
      mapped,
      ...(Object.keys(extraFields).length > 0 ? { extraFields } : {}),
      rawCells,
      errors: rowErrors,
      warnings: rowWarnings,
    };

    if (rowErrors.length > 0) {
      invalidRows.push(entry);
    } else {
      validRows.push(entry);
    }
  }

  return {
    headers: parsed.headers,
    suggestedMapping,
    ...(diagnostics && diagnostics.ambiguousColumns.length > 0
      ? { ambiguousColumns: diagnostics.ambiguousColumns }
      : {}),
    ...(unmappedHeaders.length > 0 ? { unmappedHeaders } : {}),
    validRows,
    invalidRows,
    parseErrors: parsed.errors,
    warnings,
    totalDataRows: parsed.rows.length,
  };
}

// ---------------------------------------------------------------------------
// 2. Safe Markdown Parser (Frontmatter Treated as Untrusted)
// ---------------------------------------------------------------------------

export interface MarkdownHeading {
  level: 1 | 2 | 3 | 4 | 5 | 6;
  text: string;
}

export interface MarkdownLink {
  label: string;
  url: string;
}

export interface MarkdownParseResult {
  title: string;
  bodyMarkdown: string;
  hasFrontmatter: boolean;
  /** Sanitized, non-sensitive metadata candidates ONLY — never auto-trusted as permissions/IDs. */
  candidateMetadata: Record<string, string | string[]>;
  quarantinedKeys: string[];
  headings: MarkdownHeading[];
  paragraphs: string[];
  lists: string[][];
  links: MarkdownLink[];
  warnings: string[];
}

function parseSimpleYamlFrontmatter(rawYaml: string): {
  candidateMetadata: Record<string, string | string[]>;
  quarantinedKeys: string[];
  warnings: string[];
} {
  const candidateMetadata: Record<string, string | string[]> = {};
  const quarantinedKeys: string[] = [];
  const warnings: string[] = [];
  const lines = rawYaml.split(/\r?\n/);

  let activeListKey: string | null = null;
  let activeListValues: string[] = [];

  const flushList = () => {
    if (activeListKey) {
      candidateMetadata[activeListKey] = activeListValues;
      activeListKey = null;
      activeListValues = [];
    }
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    // Continuation list item "- value"
    const listItemMatch = rawLine.match(/^\s*-\s+(.+)$/);
    if (listItemMatch && activeListKey) {
      activeListValues.push(listItemMatch[1].trim().replace(/^["']|["']$/g, ''));
      continue;
    }

    flushList();

    const kvMatch = rawLine.match(/^([A-Za-z0-9_-]+)\s*:\s*(.*)$/);
    if (!kvMatch) {
      warnings.push(`Ignored unsupported frontmatter line: "${trimmed.slice(0, 60)}"`);
      continue;
    }

    const key = kvMatch[1].trim();
    const rawVal = kvMatch[2].trim();

    if (DANGEROUS_KEYS.has(key) || UNTRUSTED_QUARANTINED_KEYS.has(key)) {
      quarantinedKeys.push(key);
      warnings.push(
        `Ignored untrusted frontmatter key "${key}" (system/permission metadata cannot be imported from Markdown).`
      );
      continue;
    }

    if (rawVal === '') {
      activeListKey = key;
      activeListValues = [];
      continue;
    }

    // Inline YAML array [a, b, c]
    if (rawVal.startsWith('[') && rawVal.endsWith(']')) {
      const inner = rawVal.slice(1, -1).trim();
      candidateMetadata[key] = inner
        ? inner
            .split(',')
            .map((s) => s.trim().replace(/^["']|["']$/g, ''))
            .filter(Boolean)
        : [];
      continue;
    }

    candidateMetadata[key] = rawVal.replace(/^["']|["']$/g, '');
  }

  flushList();
  return { candidateMetadata, quarantinedKeys, warnings };
}

/**
 * Parses a Markdown document safely while preserving structure (headings,
 * paragraphs, lists, safe links). Frontmatter is isolated as untrusted candidates.
 */
export function parseMarkdownDocument(
  rawText: string,
  fallbackTitle = ''
): MarkdownParseResult {
  const warnings: string[] = [];
  const text = rawText.charCodeAt(0) === 0xfeff ? rawText.slice(1) : rawText;

  let hasFrontmatter = false;
  let bodyMarkdown = text;
  let candidateMetadata: Record<string, string | string[]> = {};
  let quarantinedKeys: string[] = [];

  const fmMatch = text.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (fmMatch) {
    hasFrontmatter = true;
    const fm = parseSimpleYamlFrontmatter(fmMatch[1]);
    candidateMetadata = fm.candidateMetadata;
    quarantinedKeys = fm.quarantinedKeys;
    warnings.push(...fm.warnings);
    bodyMarkdown = text.slice(fmMatch[0].length);
  }

  const headings: MarkdownHeading[] = [];
  const paragraphs: string[] = [];
  const lists: string[][] = [];
  const links: MarkdownLink[] = [];

  const lines = bodyMarkdown.split(/\r?\n/);
  let inCodeBlock = false;
  let currentParagraph: string[] = [];
  let currentList: string[] = [];

  const flushParagraph = () => {
    if (currentParagraph.length > 0) {
      paragraphs.push(currentParagraph.join(' ').trim());
      currentParagraph = [];
    }
  };

  const flushList = () => {
    if (currentList.length > 0) {
      lists.push(currentList);
      currentList = [];
    }
  };

  const linkRegex = /\[([^\]]+)\]\(([^)\s]+)\)/g;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();

    if (/^```/.test(trimmed)) {
      flushParagraph();
      flushList();
      inCodeBlock = !inCodeBlock;
      continue;
    }

    if (inCodeBlock) continue;

    if (trimmed === '') {
      flushParagraph();
      flushList();
      continue;
    }

    // Extract Markdown links from non-code lines (reject non-http(s) schemes)
    for (const m of trimmed.matchAll(linkRegex)) {
      const label = m[1].trim();
      const url = m[2].trim();
      if (isSafeHttpUrl(url)) {
        links.push({ label, url });
      } else {
        warnings.push(`Skipped unsafe or unsupported link URL scheme: "${url.slice(0, 60)}"`);
      }
    }

    const headingMatch = trimmed.match(/^(#{1,6})\s+(.+)$/);
    if (headingMatch) {
      flushParagraph();
      flushList();
      headings.push({
        level: headingMatch[1].length as 1 | 2 | 3 | 4 | 5 | 6,
        text: headingMatch[2].trim(),
      });
      continue;
    }

    const listMatch = trimmed.match(/^(?:[-*+]|\d+\.)\s+(?:\[[ xX]\]\s+)?(.+)$/);
    if (listMatch) {
      flushParagraph();
      currentList.push(listMatch[1].trim());
      continue;
    }

    flushList();
    currentParagraph.push(trimmed);
  }

  flushParagraph();
  flushList();

  const candidateTitle =
    typeof candidateMetadata.title === 'string' && candidateMetadata.title.trim()
      ? candidateMetadata.title.trim()
      : '';
  const firstH1 = headings.find((h) => h.level === 1)?.text ?? '';
  const title = candidateTitle || firstH1 || fallbackTitle;

  return {
    title,
    bodyMarkdown: bodyMarkdown.trim(),
    hasFrontmatter,
    candidateMetadata,
    quarantinedKeys,
    headings,
    paragraphs,
    lists,
    links,
    warnings,
  };
}

// ---------------------------------------------------------------------------
// 3. Generic JSON Dataset Classifier & Validator
// ---------------------------------------------------------------------------

export type JsonClassificationKind =
  | 'native_backup'
  | 'generic_dataset'
  | 'single_record'
  | 'invalid';

export interface ValidatedJsonRecord {
  index: number;
  data: Record<string, unknown>;
  quarantinedKeys: string[];
  warnings: string[];
}

export interface InvalidJsonRecord {
  index: number;
  reason: string;
}

export interface JsonClassificationResult {
  kind: JsonClassificationKind;
  backupVersion?: number;
  sourceContainerKey?: string;
  validRecords: ValidatedJsonRecord[];
  invalidRecords: InvalidJsonRecord[];
  recognizedKeys: string[];
  unrecognizedKeys: string[];
  warnings: string[];
  error?: string;
}

const KNOWN_DATASET_CONTAINER_KEYS = [
  'sourceReferences',
  'researchRecords',
  'references',
  'records',
  'items',
  'sources',
  'entries',
  'bookmarks',
  'data',
] as const;

const RECOGNIZED_RECORD_KEYS = new Set([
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

/**
 * Classifies JSON text as a native Messy Inspiration backup, a generic
 * structured dataset, a single record object, or invalid JSON.
 * Quarantines dangerous and system/permission keys in generic datasets.
 */
export function classifyAndParseJsonDataset(rawText: string): JsonClassificationResult {
  const warnings: string[] = [];
  let parsedRaw: unknown;

  try {
    const cleanText = rawText.charCodeAt(0) === 0xfeff ? rawText.slice(1) : rawText;
    parsedRaw = JSON.parse(cleanText);
  } catch (err) {
    return {
      kind: 'invalid',
      validRecords: [],
      invalidRecords: [],
      recognizedKeys: [],
      unrecognizedKeys: [],
      warnings,
      error: `Invalid JSON: ${err instanceof Error ? err.message : String(err)}`,
    };
  }

  const sanitized = sanitizeUntrustedObject(parsedRaw);

  if (sanitized === null || typeof sanitized !== 'object') {
    return {
      kind: 'invalid',
      validRecords: [],
      invalidRecords: [],
      recognizedKeys: [],
      unrecognizedKeys: [],
      warnings,
      error: 'JSON root must be an object or an array of objects.',
    };
  }

  // Native Messy Inspiration backup detection
  if (!Array.isArray(sanitized)) {
    const obj = sanitized as Record<string, unknown>;
    const isNativeBackup =
      obj.appName === NATIVE_BACKUP_APP_NAME ||
      obj.schemaId === NATIVE_BACKUP_SCHEMA_ID;
    if (isNativeBackup) {
      const rawVersion = obj.exportVersion;
      const version =
        rawVersion === undefined || rawVersion === null
          ? 1
          : typeof rawVersion === 'number' && Number.isFinite(rawVersion)
            ? Math.floor(rawVersion)
            : NaN;
      if (
        Number.isNaN(version) ||
        version < 1 ||
        version > MAX_SUPPORTED_BACKUP_VERSION
      ) {
        return {
          kind: 'invalid',
          backupVersion: Number.isNaN(version) ? undefined : version,
          validRecords: [],
          invalidRecords: [],
          recognizedKeys: [],
          unrecognizedKeys: [],
          warnings,
          error: `Unsupported native backup version: ${String(rawVersion)}.`,
        };
      }
      return {
        kind: 'native_backup',
        backupVersion: version,
        validRecords: [],
        invalidRecords: [],
        recognizedKeys: [],
        unrecognizedKeys: [],
        warnings,
      };
    }
  }

  // Generic dataset or single record extraction
  let kind: JsonClassificationKind = 'generic_dataset';
  let sourceContainerKey: string | undefined;
  let items: unknown[] = [];

  if (Array.isArray(sanitized)) {
    items = sanitized;
  } else {
    const obj = sanitized as Record<string, unknown>;
    const matchedKey = KNOWN_DATASET_CONTAINER_KEYS.find((k) => Array.isArray(obj[k]));
    if (matchedKey) {
      sourceContainerKey = matchedKey;
      items = obj[matchedKey] as unknown[];
    } else {
      kind = 'single_record';
      items = [obj];
    }
  }

  if (items.length === 0) {
    return {
      kind: 'invalid',
      sourceContainerKey,
      validRecords: [],
      invalidRecords: [],
      recognizedKeys: [],
      unrecognizedKeys: [],
      warnings,
      error: 'JSON dataset contains no records.',
    };
  }

  const validRecords: ValidatedJsonRecord[] = [];
  const invalidRecords: InvalidJsonRecord[] = [];
  const recognizedSet = new Set<string>();
  const unrecognizedSet = new Set<string>();

  for (let i = 0; i < items.length; i++) {
    const entry = items[i];
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      invalidRecords.push({
        index: i,
        reason: `Item at index ${i} is not a JSON object.`,
      });
      continue;
    }

    const rawObj = entry as Record<string, unknown>;
    const cleanData: Record<string, unknown> = {};
    const quarantinedKeys: string[] = [];
    const itemWarnings: string[] = [];

    for (const key of Object.keys(rawObj)) {
      if (isQuarantinedUntrustedKey(key)) {
        quarantinedKeys.push(key);
        itemWarnings.push(
          `Quarantined restricted field "${key}" from generic JSON import.`
        );
        continue;
      }
      if (RECOGNIZED_RECORD_KEYS.has(key)) {
        recognizedSet.add(key);
      } else {
        unrecognizedSet.add(key);
      }
      cleanData[key] = rawObj[key];
    }

    const urlCandidate = String(
      cleanData.sourceUrl ?? cleanData.url ?? cleanData.link ?? ''
    ).trim();
    if (urlCandidate && !isSafeHttpUrl(urlCandidate)) {
      invalidRecords.push({
        index: i,
        reason: `Item at index ${i} contains an invalid or unsupported URL scheme: "${urlCandidate}".`,
      });
      continue;
    }

    if (Object.keys(cleanData).length === 0) {
      invalidRecords.push({
        index: i,
        reason: `Item at index ${i} contains no usable fields.`,
      });
      continue;
    }

    validRecords.push({
      index: i,
      data: cleanData,
      quarantinedKeys,
      warnings: itemWarnings,
    });
  }

  if (validRecords.length === 0 && invalidRecords.length > 0) {
    warnings.push('No valid records could be extracted from the JSON file.');
  }

  return {
    kind,
    sourceContainerKey,
    validRecords,
    invalidRecords,
    recognizedKeys: Array.from(recognizedSet),
    unrecognizedKeys: Array.from(unrecognizedSet),
    warnings,
  };
}

// ---------------------------------------------------------------------------
// 4. Safe ZIP Archive Inspector (Pre-Extraction Header Scan + Runtime Caps)
// ---------------------------------------------------------------------------

export interface ZipSecurityViolation {
  code:
    | 'entry_count_exceeded'
    | 'file_size_exceeded'
    | 'total_size_exceeded'
    | 'compression_ratio_exceeded'
    | 'symlink_forbidden'
    | 'path_unsafe'
    | 'encrypted_entry_forbidden'
    | 'malformed_archive';
  entryPath?: string;
  message: string;
}

export interface InspectedZipEntry {
  rawName: string;
  normalizedPath: string;
  fileName: string;
  folderPath: string[];
  folderName: string;
  kind: BulkImportEntryKind;
  method?: number;
  compressedSize: number;
  uncompressedSize: number;
  compressionRatio: number;
}

export interface ZipInspectionReport {
  ok: boolean;
  archiveKind: 'native_backup' | 'generic_archive' | 'invalid';
  backupVersion?: number;
  totalEntries: number;
  totalCompressedBytes: number;
  totalUncompressedBytes: number;
  entries: InspectedZipEntry[];
  directoryCount: number;
  unsupportedCount: number;
  securityViolations: ZipSecurityViolation[];
  warnings: string[];
  limitsUsed: ZipSafetyLimits;
}

interface RawCentralDirSummary {
  ok: boolean;
  entries: Array<{
    name: string;
    method: number;
    compressedSize: number;
    uncompressedSize: number;
    flags: number;
    isSymlink: boolean;
  }>;
  violations: ZipSecurityViolation[];
}

/**
 * Shared Q7 size and compression-ratio validator used by BOTH the pre-JSZip
 * Central Directory scan and the post-loadAsync JSZip inspection pass.
 *
 * Explicit handling for `compressedSize > 0 && uncompressedSize === 0`:
 * - Standard empty DEFLATE stream (method 8) is strictly 2 bytes (`0x03 0x00`).
 * - Any other non-empty compressed payload declaring 0 uncompressed bytes is
 *   rejected as malformed/suspicious metadata (prevents ratio-check bypass).
 */
function validateZipEntrySizesAndRatio(params: {
  name: string;
  method?: number;
  compressedSize: number;
  uncompressedSize: number;
  runningUncompressed: number;
  limits: ZipSafetyLimits;
}): {
  violations: ZipSecurityViolation[];
  newRunningUncompressed: number;
  fatalTotalExceeded: boolean;
  ratio: number;
} {
  const { name, method, compressedSize, uncompressedSize, limits } = params;
  const violations: ZipSecurityViolation[] = [];

  if (uncompressedSize > limits.maxFileUncompressedBytes) {
    violations.push({
      code: 'file_size_exceeded',
      entryPath: name,
      message: `Archive entry "${name}" exceeds the max uncompressed file size (${Math.round(
        limits.maxFileUncompressedBytes / (1024 * 1024)
      )} MB).`,
    });
  }

  const newRunningUncompressed = params.runningUncompressed + uncompressedSize;
  let fatalTotalExceeded = false;
  if (newRunningUncompressed > limits.maxTotalUncompressedBytes) {
    violations.push({
      code: 'total_size_exceeded',
      entryPath: name,
      message: `ZIP archive total uncompressed size exceeds the maximum allowed (${Math.round(
        limits.maxTotalUncompressedBytes / (1024 * 1024 * 1024)
      )} GB).`,
    });
    fatalTotalExceeded = true;
  }

  let ratio = 1;
  if (compressedSize === 0 && uncompressedSize > 0) {
    ratio = Infinity;
    violations.push({
      code: 'compression_ratio_exceeded',
      entryPath: name,
      message: `Archive entry "${name}" reports uncompressed data with zero compressed bytes (suspicious ratio).`,
    });
  } else if (compressedSize > 0 && uncompressedSize === 0) {
    const isGenuineEmptyDeflate = method === 8 && compressedSize <= 2;
    if (!isGenuineEmptyDeflate) {
      violations.push({
        code: 'malformed_archive',
        entryPath: name,
        message: `Archive entry "${name}" declares zero uncompressed bytes with ${compressedSize} compressed bytes (suspicious or spoofed size metadata).`,
      });
    }
    ratio = 1;
  } else if (compressedSize > 0) {
    ratio = uncompressedSize / compressedSize;
    if (ratio > limits.maxCompressionRatio) {
      violations.push({
        code: 'compression_ratio_exceeded',
        entryPath: name,
        message: `Archive entry "${name}" compression ratio (${ratio.toFixed(1)}:1) exceeds limit (${limits.maxCompressionRatio}:1).`,
      });
    }
  }

  return { violations, newRunningUncompressed, fatalTotalExceeded, ratio };
}

const EOCD_SIGNATURE = 0x06054b50;
const CDFH_SIGNATURE = 0x02014b50;
const ZIP64_MARKER_32 = 0xffffffff;
const ZIP64_MARKER_16 = 0xffff;
const S_IFMT = 0o170000;
const S_IFLNK = 0o120000;

/**
 * Parses the ZIP Central Directory directly BEFORE invoking JSZip.loadAsync
 * so zip-bombs, huge entry counts, symlinks, encrypted entries, and path
 * traversal are rejected before JSZip allocates entry objects or inflates data.
 */
function scanZipCentralDirectory(
  bytes: Uint8Array,
  limits: ZipSafetyLimits
): RawCentralDirSummary {
  const violations: ZipSecurityViolation[] = [];
  const entries: RawCentralDirSummary['entries'] = [];

  if (bytes.byteLength < 22) {
    violations.push({
      code: 'malformed_archive',
      message: 'File is too small to be a valid ZIP archive.',
    });
    return { ok: false, entries, violations };
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const minEocdOffset = Math.max(0, bytes.byteLength - (22 + 65535));
  let eocdOffset = -1;

  for (let i = bytes.byteLength - 22; i >= minEocdOffset; i--) {
    if (view.getUint32(i, true) === EOCD_SIGNATURE) {
      eocdOffset = i;
      break;
    }
  }

  if (eocdOffset < 0) {
    violations.push({
      code: 'malformed_archive',
      message: 'ZIP End-of-Central-Directory signature not found.',
    });
    return { ok: false, entries, violations };
  }

  const totalEntriesDeclared = view.getUint16(eocdOffset + 10, true);
  const cdSize = view.getUint32(eocdOffset + 12, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);

  if (
    totalEntriesDeclared === ZIP64_MARKER_16 ||
    cdSize === ZIP64_MARKER_32 ||
    cdOffset === ZIP64_MARKER_32
  ) {
    violations.push({
      code: 'total_size_exceeded',
      message: 'ZIP64 archives exceed the safe browser import size threshold.',
    });
    return { ok: false, entries, violations };
  }

  if (totalEntriesDeclared > limits.maxEntries) {
    violations.push({
      code: 'entry_count_exceeded',
      message: `ZIP archive declares ${totalEntriesDeclared} entries, exceeding the maximum allowed (${limits.maxEntries}).`,
    });
    return { ok: false, entries, violations };
  }

  if (cdOffset + cdSize > bytes.byteLength) {
    violations.push({
      code: 'malformed_archive',
      message: 'ZIP Central Directory extends past end of file.',
    });
    return { ok: false, entries, violations };
  }

  const decoder = new TextDecoder('utf-8', { fatal: false });
  let offset = cdOffset;
  let runningUncompressed = 0;

  for (let i = 0; i < totalEntriesDeclared; i++) {
    if (offset + 46 > bytes.byteLength) {
      violations.push({
        code: 'malformed_archive',
        message: 'Truncated ZIP Central Directory entry header.',
      });
      return { ok: false, entries, violations };
    }
    if (view.getUint32(offset, true) !== CDFH_SIGNATURE) {
      violations.push({
        code: 'malformed_archive',
        message: 'Invalid ZIP Central Directory entry signature.',
      });
      return { ok: false, entries, violations };
    }

    const versionMadeBy = view.getUint16(offset + 4, true);
    const flags = view.getUint16(offset + 8, true);
    const method = view.getUint16(offset + 10, true);
    const compressedSize = view.getUint32(offset + 20, true);
    const uncompressedSize = view.getUint32(offset + 24, true);
    const fileNameLen = view.getUint16(offset + 28, true);
    const extraLen = view.getUint16(offset + 30, true);
    const commentLen = view.getUint16(offset + 32, true);
    const externalAttr = view.getUint32(offset + 38, true);

    const nameEnd = offset + 46 + fileNameLen;
    const nextOffset = nameEnd + extraLen + commentLen;
    if (nextOffset > bytes.byteLength) {
      violations.push({
        code: 'malformed_archive',
        message: 'Truncated ZIP entry filename or metadata.',
      });
      return { ok: false, entries, violations };
    }

    const nameBytes = bytes.subarray(offset + 46, nameEnd);
    const name = decoder.decode(nameBytes);

    // Check Unix symlink bit (host OS 3 = Unix)
    const hostOs = (versionMadeBy >>> 8) & 0xff;
    const unixMode = (externalAttr >>> 16) & 0xffff;
    const isSymlink =
      (hostOs === 3 || unixMode !== 0) && (unixMode & S_IFMT) === S_IFLNK;

    if (isSymlink) {
      violations.push({
        code: 'symlink_forbidden',
        entryPath: name,
        message: `Archive entry "${name}" is a symbolic link, which is forbidden for security.`,
      });
    }

    if ((flags & 0x0001) !== 0) {
      violations.push({
        code: 'encrypted_entry_forbidden',
        entryPath: name,
        message: `Archive entry "${name}" is encrypted and cannot be safely inspected.`,
      });
    }

    const pathCheck = validateArchiveEntryPath(name, limits.maxFolderDepth);
    if (!pathCheck.ok) {
      violations.push({
        code: 'path_unsafe',
        entryPath: name,
        message: pathCheck.message,
      });
    }

    const sizeCheck = validateZipEntrySizesAndRatio({
      name,
      method,
      compressedSize,
      uncompressedSize,
      runningUncompressed,
      limits,
    });
    violations.push(...sizeCheck.violations);
    runningUncompressed = sizeCheck.newRunningUncompressed;
    if (sizeCheck.fatalTotalExceeded) {
      return { ok: false, entries, violations };
    }

    entries.push({
      name,
      method,
      compressedSize,
      uncompressedSize,
      flags,
      isSymlink,
    });

    offset = nextOffset;
  }

  return {
    ok: violations.length === 0,
    entries,
    violations,
  };
}

function getInternalZipEntrySizes(entry: JSZip.JSZipObject): {
  compressedSize: number;
  uncompressedSize: number;
  method?: number;
  unixPermissions?: number;
} {
  const internal = entry as unknown as {
    _data?: {
      compressedSize?: number;
      uncompressedSize?: number;
      compression?: { magic?: string };
    };
    unixPermissions?: number | null;
  };
  let method: number | undefined;
  const magic = internal._data?.compression?.magic;
  if (magic === '\x00\x00') method = 0;
  else if (magic === '\x08\x00') method = 8;
  return {
    compressedSize:
      typeof internal._data?.compressedSize === 'number'
        ? internal._data.compressedSize
        : 0,
    uncompressedSize:
      typeof internal._data?.uncompressedSize === 'number'
        ? internal._data.uncompressedSize
        : 0,
    method,
    unixPermissions:
      typeof internal.unixPermissions === 'number'
        ? internal.unixPermissions
        : undefined,
  };
}

export interface InspectedZipArchiveHandle {
  report: ZipInspectionReport;
  /** Validated JSZip instance reused by callers to avoid calling JSZip.loadAsync twice. */
  zip?: JSZip;
}

export const MAX_BACKUP_JSON_INSPECTION_BYTES = 32 * 1024 * 1024;
const BACKUP_PREFIX_PEEK_BYTES = 64 * 1024;

const NATIVE_APP_NAME_PREFIX_RE = /"appName"\s*:\s*"Messy Inspiration"/;
const NATIVE_SCHEMA_ID_PREFIX_RE = /"schemaId"\s*:\s*"messy-inspiration-backup"/;
const NATIVE_EXPORT_VERSION_PREFIX_RE = /"exportVersion"\s*:\s*(\d+)/;

/**
 * Inspects a bounded prefix string of a JSON file for native Messy Inspiration
 * backup markers without parsing or inflating the full archive entry.
 */
export function detectNativeBackupPrefix(prefix: string): {
  isNative: boolean;
  backupVersion?: number;
} {
  const cleaned = prefix.replace(/^\uFEFF/, '');
  const trimmed = cleaned.trimStart();
  if (!trimmed.startsWith('{')) {
    return { isNative: false };
  }
  const hasMarker =
    NATIVE_APP_NAME_PREFIX_RE.test(trimmed) ||
    NATIVE_SCHEMA_ID_PREFIX_RE.test(trimmed);
  if (!hasMarker) {
    return { isNative: false };
  }
  const versionMatch = NATIVE_EXPORT_VERSION_PREFIX_RE.exec(trimmed);
  let backupVersion: number | undefined;
  if (versionMatch) {
    const parsed = Number.parseInt(versionMatch[1], 10);
    if (Number.isFinite(parsed) && parsed >= 1 && parsed <= MAX_SUPPORTED_BACKUP_VERSION) {
      backupVersion = parsed;
    }
  }
  return { isNative: true, backupVersion };
}

async function peekZipEntryPrefixText(
  entry: JSZip.JSZipObject,
  maxPrefixBytes: number = BACKUP_PREFIX_PEEK_BYTES
): Promise<string> {
  const internalStream = (
    entry as unknown as {
      internalStream?: (type: 'uint8array') => {
        on: (event: string, cb: (arg?: unknown) => void) => unknown;
        resume: () => void;
        pause: () => void;
      };
    }
  ).internalStream;

  if (typeof internalStream !== 'function') {
    throw new Error('Streaming prefix inspection is unavailable for this ZIP entry.');
  }

  return new Promise<string>((resolve, reject) => {
    const chunks: Uint8Array[] = [];
    let collected = 0;
    let settled = false;
    const stream = internalStream.call(entry, 'uint8array');

    const finish = () => {
      if (settled) return;
      settled = true;
      try {
        stream.pause();
      } catch {
        // ignore
      }
      const length = Math.min(collected, maxPrefixBytes);
      const merged = new Uint8Array(length);
      let offset = 0;
      for (const chunk of chunks) {
        if (offset >= length) break;
        const take = Math.min(chunk.byteLength, length - offset);
        merged.set(chunk.subarray(0, take), offset);
        offset += take;
      }
      chunks.length = 0;
      resolve(new TextDecoder('utf-8', { fatal: false }).decode(merged));
    };

    stream.on('data', (chunk?: unknown) => {
      if (settled) return;
      const arr = chunk instanceof Uint8Array ? chunk : new Uint8Array();
      if (arr.byteLength > 0) {
        const remaining = maxPrefixBytes - collected;
        if (remaining > 0) {
          chunks.push(arr.byteLength > remaining ? arr.subarray(0, remaining) : arr);
          collected += Math.min(arr.byteLength, remaining);
        }
      }
      if (collected >= maxPrefixBytes) {
        finish();
      }
    });

    stream.on('error', (err?: unknown) => {
      if (settled) return;
      settled = true;
      chunks.length = 0;
      reject(err instanceof Error ? err : new Error(String(err)));
    });

    stream.on('end', () => {
      finish();
    });

    stream.resume();
  });
}

/**
 * Validates a ZIP archive (pre-JSZip Central Directory scan + post-loadAsync
 * Q7 limit re-verification) and returns both the report and the validated JSZip
 * handle so callers never need to call `JSZip.loadAsync` a second time.
 *
 * When validation fails, `zip` is omitted so allocated structures can be GC'd.
 */
export async function inspectAndOpenZipArchive(
  input: Blob | ArrayBuffer | Uint8Array,
  overrideLimits?: Partial<ZipSafetyLimits>
): Promise<InspectedZipArchiveHandle> {
  const limits: ZipSafetyLimits = {
    ...ZIP_SAFETY_LIMITS,
    ...overrideLimits,
  };

  let bytes: Uint8Array;
  try {
    if (input instanceof Uint8Array) {
      bytes = input;
    } else if (input instanceof ArrayBuffer) {
      bytes = new Uint8Array(input);
    } else {
      bytes = new Uint8Array(await input.arrayBuffer());
    }
  } catch (err) {
    return {
      report: {
        ok: false,
        archiveKind: 'invalid',
        totalEntries: 0,
        totalCompressedBytes: 0,
        totalUncompressedBytes: 0,
        entries: [],
        directoryCount: 0,
        unsupportedCount: 0,
        securityViolations: [
          {
            code: 'malformed_archive',
            message: `Could not read ZIP file: ${err instanceof Error ? err.message : String(err)}`,
          },
        ],
        warnings: [],
        limitsUsed: limits,
      },
    };
  }

  // Step 1: Pre-JSZip central directory security scan
  const cdScan = scanZipCentralDirectory(bytes, limits);
  if (!cdScan.ok) {
    return {
      report: {
        ok: false,
        archiveKind: 'invalid',
        totalEntries: cdScan.entries.length,
        totalCompressedBytes: cdScan.entries.reduce((s, e) => s + e.compressedSize, 0),
        totalUncompressedBytes: cdScan.entries.reduce((s, e) => s + e.uncompressedSize, 0),
        entries: [],
        directoryCount: 0,
        unsupportedCount: 0,
        securityViolations: cdScan.violations,
        warnings: [],
        limitsUsed: limits,
      },
    };
  }

  const cdMethodByName = new Map<string, number>();
  for (const cdEntry of cdScan.entries) {
    cdMethodByName.set(cdEntry.name, cdEntry.method);
  }

  // Step 2: Confirm archive via JSZip without inflating entry payloads
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(bytes);
  } catch (err) {
    return {
      report: {
        ok: false,
        archiveKind: 'invalid',
        totalEntries: 0,
        totalCompressedBytes: 0,
        totalUncompressedBytes: 0,
        entries: [],
        directoryCount: 0,
        unsupportedCount: 0,
        securityViolations: [
          {
            code: 'malformed_archive',
            message: `Archive failed ZIP integrity check: ${err instanceof Error ? err.message : String(err)}`,
          },
        ],
        warnings: [],
        limitsUsed: limits,
      },
    };
  }

  const securityViolations: ZipSecurityViolation[] = [];
  const warnings: string[] = [];
  const inspectedEntries: InspectedZipEntry[] = [];
  let directoryCount = 0;
  let unsupportedCount = 0;
  let totalCompressedBytes = 0;
  let totalUncompressedBytes = 0;

  const allKeys = Object.keys(zip.files);
  if (allKeys.length > limits.maxEntries) {
    securityViolations.push({
      code: 'entry_count_exceeded',
      message: `ZIP archive contains ${allKeys.length} entries, exceeding the maximum allowed (${limits.maxEntries}).`,
    });
  }

  for (const rawName of allKeys) {
    const entry = zip.files[rawName];
    const sizes = getInternalZipEntrySizes(entry);
    const method = sizes.method ?? cdMethodByName.get(rawName);

    if (
      typeof sizes.unixPermissions === 'number' &&
      (sizes.unixPermissions & S_IFMT) === S_IFLNK
    ) {
      securityViolations.push({
        code: 'symlink_forbidden',
        entryPath: rawName,
        message: `Archive entry "${rawName}" is a symbolic link, which is forbidden.`,
      });
      continue;
    }

    const pathCheck = validateArchiveEntryPath(rawName, limits.maxFolderDepth);
    if (!pathCheck.ok) {
      securityViolations.push({
        code: 'path_unsafe',
        entryPath: rawName,
        message: pathCheck.message,
      });
      continue;
    }

    if (entry.dir || pathCheck.isDirectory) {
      directoryCount += 1;
      continue;
    }

    // Ignore macOS metadata folders silently as a warning rather than treating as user assets
    if (
      pathCheck.segments[0] === '__MACOSX' ||
      pathCheck.fileName === '.DS_Store'
    ) {
      warnings.push(`System metadata entry "${pathCheck.normalizedPath}" will be skipped.`);
      continue;
    }

    // Step 2 Q7 re-verification (never trust central-directory pre-scan alone)
    const sizeCheck = validateZipEntrySizesAndRatio({
      name: rawName,
      method,
      compressedSize: sizes.compressedSize,
      uncompressedSize: sizes.uncompressedSize,
      runningUncompressed: totalUncompressedBytes,
      limits,
    });
    totalCompressedBytes += sizes.compressedSize;
    totalUncompressedBytes = sizeCheck.newRunningUncompressed;
    if (sizeCheck.violations.length > 0) {
      securityViolations.push(...sizeCheck.violations);
      if (sizeCheck.fatalTotalExceeded) break;
      continue;
    }

    const ratio = sizeCheck.ratio;
    const kind = classifyImportFileKind(pathCheck.fileName);
    if (kind === 'unsupported') unsupportedCount += 1;

    inspectedEntries.push({
      rawName,
      normalizedPath: pathCheck.normalizedPath,
      fileName: pathCheck.fileName,
      folderPath: pathCheck.folderPath,
      folderName: pathCheck.folderName,
      kind,
      method,
      compressedSize: sizes.compressedSize,
      uncompressedSize: sizes.uncompressedSize,
      compressionRatio: Number.isFinite(ratio) ? Number(ratio.toFixed(2)) : Infinity,
    });
  }

  if (securityViolations.length > 0) {
    return {
      report: {
        ok: false,
        archiveKind: 'invalid',
        totalEntries: allKeys.length,
        totalCompressedBytes,
        totalUncompressedBytes,
        entries: [],
        directoryCount,
        unsupportedCount,
        securityViolations,
        warnings,
        limitsUsed: limits,
      },
    };
  }

  // Distinguish native Messy Inspiration backup (root backup.json matching appName/schemaId)
  const backupEntry = zip.file('backup.json');
  let archiveKind: ZipInspectionReport['archiveKind'] = 'generic_archive';
  let backupVersion: number | undefined;

  if (backupEntry) {
    const sizes = getInternalZipEntrySizes(backupEntry);
    const maxBackupJsonBytes = Math.min(
      limits.maxFileUncompressedBytes,
      MAX_BACKUP_JSON_INSPECTION_BYTES
    );
    if (sizes.uncompressedSize <= maxBackupJsonBytes) {
      try {
        const text = await readZipEntryTextSafely(backupEntry, {
          ...limits,
          maxFileUncompressedBytes: maxBackupJsonBytes,
          expectedCompressedSize: sizes.compressedSize,
          expectedMethod: sizes.method ?? cdMethodByName.get('backup.json'),
        });
        const classification = classifyAndParseJsonDataset(text);
        if (classification.kind === 'native_backup') {
          archiveKind = 'native_backup';
          backupVersion = classification.backupVersion;
        } else {
          warnings.push(
            'Found "backup.json", but it is not a native Messy Inspiration backup. Treating ZIP as a generic archive.'
          );
        }
      } catch (err) {
        warnings.push(
          `Could not inspect "backup.json": ${err instanceof Error ? err.message : String(err)}`
        );
      }
    } else {
      // C3: Never silently treat an oversized backup.json as a generic archive.
      // Read ONLY a tiny bounded prefix (<= 64 KB) to detect native backup markers
      // without inflating the full file, and reject safely.
      let detectedFromPrefix: { isNative: boolean; backupVersion?: number } = {
        isNative: false,
      };
      try {
        const prefixText = await peekZipEntryPrefixText(
          backupEntry,
          BACKUP_PREFIX_PEEK_BYTES
        );
        detectedFromPrefix = detectNativeBackupPrefix(prefixText);
      } catch {
        // Leave isNative=false; still fail closed below without falling back to generic_archive
      }

      if (detectedFromPrefix.isNative) {
        const msg = `Native Messy Inspiration backup "backup.json" exceeds the ${Math.round(
          maxBackupJsonBytes / (1024 * 1024)
        )} MB inspection limit and cannot be imported as a generic archive.`;
        return {
          report: {
            ok: false,
            archiveKind: 'native_backup',
            backupVersion: detectedFromPrefix.backupVersion,
            totalEntries: allKeys.length,
            totalCompressedBytes,
            totalUncompressedBytes,
            entries: [],
            directoryCount,
            unsupportedCount,
            securityViolations: [
              {
                code: 'file_size_exceeded',
                entryPath: 'backup.json',
                message: msg,
              },
            ],
            warnings: [...warnings, msg],
            limitsUsed: limits,
          },
        };
      }

      const msg = `"backup.json" exceeds the ${Math.round(
        maxBackupJsonBytes / (1024 * 1024)
      )} MB inspection limit and could not be verified safely; archive was rejected instead of treated as generic.`;
      return {
        report: {
          ok: false,
          archiveKind: 'invalid',
          totalEntries: allKeys.length,
          totalCompressedBytes,
          totalUncompressedBytes,
          entries: [],
          directoryCount,
          unsupportedCount,
          securityViolations: [
            {
              code: 'file_size_exceeded',
              entryPath: 'backup.json',
              message: msg,
            },
          ],
          warnings: [...warnings, msg],
          limitsUsed: limits,
        },
      };
    }
  }

  return {
    report: {
      ok: true,
      archiveKind,
      backupVersion,
      totalEntries: allKeys.length,
      totalCompressedBytes,
      totalUncompressedBytes,
      entries: inspectedEntries,
      directoryCount,
      unsupportedCount,
      securityViolations: [],
      warnings,
      limitsUsed: limits,
    },
    zip,
  };
}

/**
 * Inspects a ZIP archive BEFORE extracting any file payloads.
 * Enforces all Q7 safety limits, rejects path traversal/symlinks/null bytes,
 * and distinguishes native Messy Inspiration backups from generic archives.
 */
export async function inspectZipArchive(
  input: Blob | ArrayBuffer | Uint8Array,
  overrideLimits?: Partial<ZipSafetyLimits>
): Promise<ZipInspectionReport> {
  const { report } = await inspectAndOpenZipArchive(input, overrideLimits);
  return report;
}

export interface ReadZipEntryOptions extends Partial<ZipSafetyLimits> {
  /** Declared compressed size from ZIP metadata; used to verify actual runtime compression ratio. */
  expectedCompressedSize?: number;
  /** Declared ZIP compression method (0 = STORE, 8 = DEFLATE). */
  expectedMethod?: number;
  /** Optional abort signal to stop streaming decompression and release chunk buffers promptly. */
  signal?: AbortSignal;
}

function createAbortError(message = 'Operation aborted.'): Error {
  const err = new Error(message);
  err.name = 'AbortError';
  return err;
}

/**
 * Safely reads a single JSZip entry as a Uint8Array while enforcing a hard
 * runtime byte ceiling, actual compression-ratio ceiling (defends against
 * spoofed central directory headers), and AbortSignal cancellation.
 */
export async function readZipEntryBytesSafely(
  entry: JSZip.JSZipObject,
  limits: ReadZipEntryOptions = {}
): Promise<Uint8Array> {
  if (limits.signal?.aborted) {
    throw createAbortError(`Aborted while reading archive entry "${entry.name}".`);
  }

  const maxBytes =
    limits.maxFileUncompressedBytes ?? ZIP_SAFETY_LIMITS.maxFileUncompressedBytes;
  const maxRatio =
    limits.maxCompressionRatio ?? ZIP_SAFETY_LIMITS.maxCompressionRatio;
  const expectedCompressedSize = limits.expectedCompressedSize;
  const expectedMethod = limits.expectedMethod;

  const checkActualSize = (actualBytes: number) => {
    if (actualBytes > maxBytes) {
      throw new Error(
        `Entry "${entry.name}" inflated past the allowed limit (${Math.round(
          maxBytes / (1024 * 1024)
        )} MB).`
      );
    }
    if (typeof expectedCompressedSize === 'number') {
      if (expectedCompressedSize === 0 && actualBytes > 0) {
        throw new Error(
          `Entry "${entry.name}" inflated to ${actualBytes} bytes despite declaring zero compressed bytes.`
        );
      }
      if (expectedCompressedSize > 0 && actualBytes === 0) {
        const isGenuineEmptyDeflate = expectedMethod === 8 && expectedCompressedSize <= 2;
        if (!isGenuineEmptyDeflate) {
          throw new Error(
            `Entry "${entry.name}" inflated to 0 bytes despite declaring ${expectedCompressedSize} compressed bytes (suspicious metadata).`
          );
        }
      }
      if (expectedCompressedSize > 0 && actualBytes / expectedCompressedSize > maxRatio) {
        throw new Error(
          `Entry "${entry.name}" actual compression ratio (${(
            actualBytes / expectedCompressedSize
          ).toFixed(1)}:1) exceeds limit (${maxRatio}:1).`
        );
      }
    }
  };

  // Prefer streaming byte-counter when supported so we abort BEFORE allocating huge buffers
  const internalStream = (
    entry as unknown as {
      internalStream?: (type: 'uint8array') => {
        on: (event: string, cb: (arg?: unknown) => void) => unknown;
        resume: () => void;
        pause: () => void;
      };
    }
  ).internalStream;

  if (typeof internalStream === 'function') {
    return new Promise<Uint8Array>((resolve, reject) => {
      const chunks: Uint8Array[] = [];
      let total = 0;
      let settled = false;
      const stream = internalStream.call(entry, 'uint8array');

      const cleanupAbort = () => {
        limits.signal?.removeEventListener('abort', onAbort);
      };
      const releaseChunks = () => {
        chunks.length = 0;
      };
      const onAbort = () => {
        if (settled) return;
        settled = true;
        cleanupAbort();
        try {
          stream.pause();
        } catch {
          // ignore
        }
        releaseChunks();
        reject(createAbortError(`Aborted while reading archive entry "${entry.name}".`));
      };

      if (limits.signal) {
        if (limits.signal.aborted) {
          onAbort();
          return;
        }
        limits.signal.addEventListener('abort', onAbort, { once: true });
      }

      stream.on('data', (chunk?: unknown) => {
        if (settled) return;
        if (limits.signal?.aborted) {
          onAbort();
          return;
        }
        const arr = chunk instanceof Uint8Array ? chunk : new Uint8Array();
        total += arr.byteLength;
        try {
          if (total > maxBytes) {
            throw new Error(
              `Entry "${entry.name}" inflated past the allowed limit (${Math.round(
                maxBytes / (1024 * 1024)
              )} MB).`
            );
          }
          if (
            typeof expectedCompressedSize === 'number' &&
            expectedCompressedSize === 0 &&
            total > 0
          ) {
            throw new Error(
              `Entry "${entry.name}" inflated to ${total} bytes despite declaring zero compressed bytes.`
            );
          }
          if (
            typeof expectedCompressedSize === 'number' &&
            expectedCompressedSize > 0 &&
            total / expectedCompressedSize > maxRatio
          ) {
            throw new Error(
              `Entry "${entry.name}" actual compression ratio (${(
                total / expectedCompressedSize
              ).toFixed(1)}:1) exceeds limit (${maxRatio}:1).`
            );
          }
        } catch (err) {
          settled = true;
          cleanupAbort();
          try {
            stream.pause();
          } catch {
            // ignore
          }
          releaseChunks();
          reject(err instanceof Error ? err : new Error(String(err)));
          return;
        }
        chunks.push(arr);
      });

      stream.on('error', (err?: unknown) => {
        if (settled) return;
        settled = true;
        cleanupAbort();
        releaseChunks();
        reject(err instanceof Error ? err : new Error(String(err)));
      });

      stream.on('end', () => {
        if (settled) return;
        settled = true;
        cleanupAbort();
        try {
          checkActualSize(total);
        } catch (err) {
          releaseChunks();
          reject(err instanceof Error ? err : new Error(String(err)));
          return;
        }
        const merged = new Uint8Array(total);
        let pos = 0;
        for (const c of chunks) {
          merged.set(c, pos);
          pos += c.byteLength;
        }
        releaseChunks();
        resolve(merged);
      });

      stream.resume();
    });
  }

  const out = await entry.async('uint8array');
  if (limits.signal?.aborted) {
    throw createAbortError(`Aborted while reading archive entry "${entry.name}".`);
  }
  checkActualSize(out.byteLength);
  return out;
}

export async function readZipEntryTextSafely(
  entry: JSZip.JSZipObject,
  limits: ReadZipEntryOptions = {}
): Promise<string> {
  const bytes = await readZipEntryBytesSafely(entry, limits);
  return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
}
