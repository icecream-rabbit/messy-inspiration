import {
  ReferenceAttributionRequirement,
  ReferenceCommercialUse,
  ReferenceCopyrightStatus,
  ReferenceLinkStatus,
  ReferenceType,
  ReferenceUsagePermission,
  ResearchBuddyAccess,
  ResearchEvidenceStrength,
  ResearchRecord,
  ResearchSourceOriginKind,
  ResearchVerificationStatus,
  SourceReferenceRecord,
} from '../types/models';
import { parseCsvTable } from '../services/bulkImportParsers';

export const VALID_REF_TYPES = new Set<ReferenceType>([
  'photograph',
  'image',
  'illustration',
  'article',
  'book',
  'document',
  'website',
  'video',
  'other',
]);

export const VALID_COPYRIGHT = new Set<ReferenceCopyrightStatus>([
  'unknown',
  'public_domain',
  'copyrighted',
  'creative_commons',
  'needs_verification',
]);

export const VALID_PERMISSION = new Set<ReferenceUsagePermission>([
  'personal_reference_only',
  'personal_use',
  'educational_use',
  'licensed_use',
  'permission_required',
  'restricted',
  'unknown',
]);

export const VALID_COMMERCIAL = new Set<ReferenceCommercialUse>([
  'allowed',
  'not_allowed',
  'requires_permission',
  'unknown',
]);

export const VALID_ATTRIBUTION = new Set<ReferenceAttributionRequirement>([
  'required',
  'not_required',
  'unknown',
]);

export const VALID_LINK_STATUS = new Set<ReferenceLinkStatus>([
  'not_checked',
  'available',
  'unavailable',
  'redirected',
  'check_failed',
]);

function createRefId(index = 0): string {
  return `ref_${Date.now()}_${index}_${Math.random().toString(36).slice(2, 6)}`;
}

function inferPublisherFromUrl(url: string): string {
  try {
    const parsed = new URL(url);
    return parsed.hostname.replace(/^www\./i, '');
  } catch {
    return '';
  }
}

export function createBlankReferenceRecord(
  overrides: Partial<SourceReferenceRecord> = {}
): SourceReferenceRecord {
  const now = Date.now();
  return {
    id: overrides.id || createRefId(0),
    title: overrides.title ?? '',
    sourceUrl: overrides.sourceUrl ?? '',
    creator: overrides.creator ?? '',
    publisherOrPlatform:
      overrides.publisherOrPlatform ??
      (overrides.sourceUrl ? inferPublisherFromUrl(overrides.sourceUrl) : ''),
    publicationDate: overrides.publicationDate ?? '',
    dateAdded: overrides.dateAdded ?? now,
    updatedAt: overrides.updatedAt ?? now,
    category: overrides.category ?? '',
    referenceType: overrides.referenceType ?? 'image',
    imageBlob: overrides.imageBlob,
    imageFileName: overrides.imageFileName,
    imageMimeType: overrides.imageMimeType,
    assetId: overrides.assetId,
    contentHash: overrides.contentHash,
    fileSize: overrides.fileSize,
    detachedFromFile: overrides.detachedFromFile,
    isDeleted: overrides.isDeleted,
    deletedAt: overrides.deletedAt,
    notes: overrides.notes ?? '',
    tags: overrides.tags ?? [],
    copyrightStatus: overrides.copyrightStatus ?? 'unknown',
    usagePermission: overrides.usagePermission ?? 'unknown',
    commercialUse: overrides.commercialUse ?? 'unknown',
    attribution: overrides.attribution ?? 'unknown',
    rightsNotes: overrides.rightsNotes ?? '',
    linkStatus: overrides.linkStatus ?? 'not_checked',
    linkCheckedAt: overrides.linkCheckedAt,
    linkStatusDetail: overrides.linkStatusDetail,
    folderName: overrides.folderName,
    folderPath: overrides.folderPath,
    linkedResearchRecordId: overrides.linkedResearchRecordId,
    migrationProvenance: overrides.migrationProvenance,
    migratedExtras: overrides.migratedExtras,
    linkedMessyItemIds: overrides.linkedMessyItemIds ?? [],
    linkedCanvasIds: overrides.linkedCanvasIds ?? [],
  };
}

// CSV row parsing now delegates to RFC 4180 multiline-safe `parseCsvTable` in `bulkImportParsers.ts`.

/**
 * Parses raw URL lists, Markdown links, Discord message dumps containing URLs & notes,
 * CSV reference tables, or JSON arrays into SourceReferenceRecord objects.
 * Never invents legal status — defaults unknown rights fields safely to 'unknown'.
 */
export function parseBatchReferenceInput(
  rawText: string,
  options: { defaultCategory?: string } = {}
): SourceReferenceRecord[] {
  const trimmed = rawText.trim();
  if (!trimmed) return [];

  const defaultCategory = options.defaultCategory?.trim() ?? '';
  const now = Date.now();

  // 1. JSON array or bundle
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      const list: unknown[] = Array.isArray(parsed)
        ? parsed
        : typeof parsed === 'object' &&
            parsed !== null &&
            'sourceReferences' in parsed &&
            Array.isArray((parsed as { sourceReferences: unknown[] }).sourceReferences)
          ? (parsed as { sourceReferences: unknown[] }).sourceReferences
          : typeof parsed === 'object' && parsed !== null
            ? [parsed]
            : [];

      if (list.length > 0) {
        return list
          .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
          .map((item, idx) => {
            const sourceUrl = String(item.sourceUrl ?? item.url ?? '').trim();
            const rawType = String(item.referenceType ?? item.type ?? 'image') as ReferenceType;
            const rawCopyright = String(item.copyrightStatus ?? 'unknown') as ReferenceCopyrightStatus;
            const rawPerm = String(item.usagePermission ?? 'unknown') as ReferenceUsagePermission;
            const rawComm = String(item.commercialUse ?? 'unknown') as ReferenceCommercialUse;
            const rawAttr = String(item.attribution ?? 'unknown') as ReferenceAttributionRequirement;
            const rawTags = Array.isArray(item.tags)
              ? item.tags.map((tg) => String(tg).trim()).filter(Boolean)
              : typeof item.tags === 'string'
                ? item.tags
                    .split(/[;|]/)
                    .map((s) => s.trim())
                    .filter(Boolean)
                : [];

            return createBlankReferenceRecord({
              id: createRefId(idx),
              title: String(item.title ?? '').trim(),
              sourceUrl,
              creator: String(item.creator ?? item.author ?? '').trim(),
              publisherOrPlatform:
                String(item.publisherOrPlatform ?? item.publisher ?? item.platform ?? '').trim() ||
                (sourceUrl ? inferPublisherFromUrl(sourceUrl) : ''),
              publicationDate: String(item.publicationDate ?? item.date ?? '').trim(),
              dateAdded: now + idx,
              updatedAt: now + idx,
              category: String(item.category ?? defaultCategory).trim(),
              referenceType: VALID_REF_TYPES.has(rawType) ? rawType : 'image',
              notes: String(item.notes ?? item.description ?? '').trim(),
              tags: rawTags,
              copyrightStatus: VALID_COPYRIGHT.has(rawCopyright) ? rawCopyright : 'unknown',
              usagePermission: VALID_PERMISSION.has(rawPerm) ? rawPerm : 'unknown',
              commercialUse: VALID_COMMERCIAL.has(rawComm) ? rawComm : 'unknown',
              attribution: VALID_ATTRIBUTION.has(rawAttr) ? rawAttr : 'unknown',
              rightsNotes: String(item.rightsNotes ?? '').trim(),
            });
          });
      }
    } catch {
      // Fall through to CSV / text line parser
    }
  }

  // 2. CSV detection (RFC 4180 multiline-safe; header row containing title/url/source)
  const rawLines = trimmed.split(/\r?\n/).filter((l) => l.trim().length > 0);
  const csvCandidate = rawLines.length >= 2 && rawLines[0].includes(',') ? parseCsvTable(trimmed) : null;
  if (csvCandidate && csvCandidate.headers.length >= 2 && csvCandidate.rows.length > 0) {
    const header = csvCandidate.headers.map((h) => h.toLowerCase());
    if (
      header.some((h) => h.includes('url') || h === 'title' || h === 'source')
    ) {
      const idxOf = (...candidates: string[]) =>
        header.findIndex((h) => candidates.some((c) => h === c || h.includes(c)));
      const titleIdx = idxOf('title', 'name');
      const urlIdx = idxOf('sourceurl', 'url', 'link');
      const creatorIdx = idxOf('creator', 'author', 'artist');
      const pubIdx = idxOf('publisher', 'platform', 'website', 'source');
      const pubDateIdx = idxOf('publicationdate', 'pubdate', 'date');
      const catIdx = idxOf('category');
      const typeIdx = idxOf('referencetype', 'type');
      const notesIdx = idxOf('notes', 'note', 'description');
      const tagsIdx = idxOf('tags', 'tag');
      const copyIdx = idxOf('copyright');
      const permIdx = idxOf('permission', 'usage');
      const commIdx = idxOf('commercial');
      const attrIdx = idxOf('attribution');
      const rightsNotesIdx = idxOf('rightsnotes', 'licence', 'license');

      const records: SourceReferenceRecord[] = [];
      for (let r = 0; r < csvCandidate.rows.length; r++) {
        const cols = csvCandidate.rows[r];
        const get = (i: number) => (i >= 0 && i < cols.length ? cols[i].trim() : '');
        const sourceUrl = get(urlIdx);
        const title = get(titleIdx);
        if (!sourceUrl && !title) continue;

        const rType = get(typeIdx) as ReferenceType;
        const rCopy = get(copyIdx) as ReferenceCopyrightStatus;
        const rPerm = get(permIdx) as ReferenceUsagePermission;
        const rComm = get(commIdx) as ReferenceCommercialUse;
        const rAttr = get(attrIdx) as ReferenceAttributionRequirement;

        records.push(
          createBlankReferenceRecord({
            id: createRefId(r),
            title,
            sourceUrl,
            creator: get(creatorIdx),
            publisherOrPlatform:
              get(pubIdx) || (sourceUrl ? inferPublisherFromUrl(sourceUrl) : ''),
            publicationDate: get(pubDateIdx),
            dateAdded: now + r,
            updatedAt: now + r,
            category: get(catIdx) || defaultCategory,
            referenceType: VALID_REF_TYPES.has(rType) ? rType : 'website',
            notes: get(notesIdx),
            tags: get(tagsIdx)
              ? get(tagsIdx)
                  .split(/[;|]/)
                  .map((s) => s.trim())
                  .filter(Boolean)
              : [],
            copyrightStatus: VALID_COPYRIGHT.has(rCopy) ? rCopy : 'unknown',
            usagePermission: VALID_PERMISSION.has(rPerm) ? rPerm : 'unknown',
            commercialUse: VALID_COMMERCIAL.has(rComm) ? rComm : 'unknown',
            attribution: VALID_ATTRIBUTION.has(rAttr) ? rAttr : 'unknown',
            rightsNotes: get(rightsNotesIdx),
          })
        );
      }
      if (records.length > 0) return records;
    }
  }

  // 3. Free-form lines, Markdown links, Discord dumps, or raw URL lists
  const results: SourceReferenceRecord[] = [];
  let pendingNoteLines: string[] = [];
  const mdLinkRegex = /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g;
  const bareUrlRegex = /https?:\/\/[^\s<>"')\]]+/g;

  rawLines.forEach((line, idx) => {
    const cleanLine = line.trim();
    const mdMatches = [...cleanLine.matchAll(mdLinkRegex)];
    if (mdMatches.length > 0) {
      mdMatches.forEach((m, mIdx) => {
        const title = m[1].trim();
        const url = m[2].trim();
        results.push(
          createBlankReferenceRecord({
            id: createRefId(idx * 10 + mIdx),
            title,
            sourceUrl: url,
            publisherOrPlatform: inferPublisherFromUrl(url),
            dateAdded: now + idx,
            updatedAt: now + idx,
            category: defaultCategory,
            referenceType: /\.(jpe?g|png|webp|gif|svg|avif)(\?|$)/i.test(url)
              ? 'image'
              : 'website',
            notes: pendingNoteLines.join(' ').trim(),
          })
        );
      });
      pendingNoteLines = [];
      return;
    }

    const urlMatches = [...cleanLine.matchAll(bareUrlRegex)];
    if (urlMatches.length > 0) {
      const leftoverText = cleanLine
        .replace(bareUrlRegex, '')
        .replace(/^[-*•|:\s]+|[-*•|:\s]+$/g, '')
        .trim();
      urlMatches.forEach((m, uIdx) => {
        const url = m[0].replace(/[.,;]+$/, '');
        const combinedNote = [pendingNoteLines.join(' '), leftoverText]
          .filter(Boolean)
          .join(' — ')
          .trim();
        results.push(
          createBlankReferenceRecord({
            id: createRefId(idx * 10 + uIdx),
            title: leftoverText || inferPublisherFromUrl(url),
            sourceUrl: url,
            publisherOrPlatform: inferPublisherFromUrl(url),
            dateAdded: now + idx,
            updatedAt: now + idx,
            category: defaultCategory,
            referenceType: /\.(jpe?g|png|webp|gif|svg|avif)(\?|$)/i.test(url)
              ? 'image'
              : 'website',
            notes: combinedNote,
          })
        );
      });
      pendingNoteLines = [];
    } else if (
      !/^(\w+\s*[—-]\s*\d{1,2}:\d{2}|Today at|Yesterday at)/i.test(cleanLine)
    ) {
      // Context line before a URL (typical in Discord paste exports)
      pendingNoteLines.push(cleanLine);
      if (pendingNoteLines.length > 3) pendingNoteLines.shift();
    }
  });

  return results;
}

function escapeCsvCell(value: string): string {
  const safe = value.replace(/\r?\n/g, ' ');
  if (/[",]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function exportReferencesToCsv(records: SourceReferenceRecord[]): string {
  const headers = [
    'id',
    'title',
    'sourceUrl',
    'creator',
    'publisherOrPlatform',
    'publicationDate',
    'dateAdded',
    'updatedAt',
    'category',
    'folderName',
    'referenceType',
    'copyrightStatus',
    'usagePermission',
    'commercialUse',
    'attribution',
    'rightsNotes',
    'linkStatus',
    'linkCheckedAt',
    'tags',
    'notes',
    'linkedMessyItemIds',
    'linkedCanvasIds',
    'assetId',
    'contentHash',
    'fileSize',
    'imageFileName',
    'imageMimeType',
    'detachedFromFile',
    'isDeleted',
    'deletedAt',
  ];

  const rows = records.map((r) =>
    [
      r.id,
      r.title,
      r.sourceUrl,
      r.creator,
      r.publisherOrPlatform,
      r.publicationDate,
      new Date(r.dateAdded).toISOString(),
      new Date(r.updatedAt).toISOString(),
      r.category,
      r.folderName ?? '',
      r.referenceType,
      r.copyrightStatus,
      r.usagePermission,
      r.commercialUse,
      r.attribution,
      r.rightsNotes,
      r.linkStatus,
      r.linkCheckedAt ? new Date(r.linkCheckedAt).toISOString() : '',
      r.tags.join('; '),
      r.notes,
      r.linkedMessyItemIds.join('; '),
      r.linkedCanvasIds.join('; '),
      r.assetId ?? '',
      r.contentHash ?? '',
      r.fileSize != null ? String(r.fileSize) : '',
      r.imageFileName ?? '',
      r.imageMimeType ?? '',
      r.detachedFromFile ? 'true' : '',
      r.isDeleted ? 'true' : '',
      r.deletedAt ? new Date(r.deletedAt).toISOString() : '',
    ]
      .map((cell) => escapeCsvCell(cell))
      .join(',')
  );

  return [headers.join(','), ...rows].join('\n');
}

export function exportReferencesToJson(records: SourceReferenceRecord[]): string {
  const serializable = records.map(({ imageBlob: _blob, ...rest }) => ({
    ...rest,
    hasLocalImageBlob: Boolean(_blob || rest.assetId),
  }));
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      appName: 'Messy Inspiration',
      exportType: 'source_references',
      sourceReferences: serializable,
    },
    null,
    2
  );
}

export function exportReferencesToMarkdown(records: SourceReferenceRecord[]): string {
  const lines: string[] = [
    '# Source & Reference Export',
    '',
    `Exported: ${new Date().toISOString()}`,
    `Records: ${records.length}`,
    '',
    '---',
    '',
  ];

  records.forEach((r, idx) => {
    lines.push(`## ${idx + 1}. ${r.title || r.imageFileName || r.sourceUrl || r.id}`);
    if (r.isDeleted) lines.push('- **Status**: In Trash');
    if (r.sourceUrl) lines.push(`- **Source URL**: ${r.sourceUrl}`);
    if (r.creator) lines.push(`- **Creator**: ${r.creator}`);
    if (r.publisherOrPlatform) lines.push(`- **Publisher / Platform**: ${r.publisherOrPlatform}`);
    if (r.publicationDate) lines.push(`- **Publication Date**: ${r.publicationDate}`);
    if (r.category) lines.push(`- **Category**: ${r.category}`);
    if (r.folderName) lines.push(`- **Folder / Collection**: ${r.folderName}`);
    lines.push(`- **Type**: ${r.referenceType}`);
    if (r.tags.length > 0) lines.push(`- **Tags**: ${r.tags.join(', ')}`);
    if (r.imageFileName) lines.push(`- **Local File**: ${r.imageFileName}${r.detachedFromFile ? ' (detached)' : ''}`);
    if (r.contentHash) lines.push(`- **SHA-256**: \`${r.contentHash}\``);
    lines.push(
      `- **Rights**: copyright=${r.copyrightStatus}, permission=${r.usagePermission}, commercial=${r.commercialUse}, attribution=${r.attribution}`
    );
    if (r.rightsNotes) lines.push(`- **Rights Notes**: ${r.rightsNotes}`);
    if (r.linkStatus !== 'not_checked') lines.push(`- **Link Status**: ${r.linkStatus}`);
    if (r.notes) {
      lines.push('');
      lines.push('### Notes');
      lines.push(r.notes);
    }
    lines.push('');
  });

  return lines.join('\n').trim() + '\n';
}

// ---------------------------------------------------------------------------
// AI Mode Research Library Helpers
// ---------------------------------------------------------------------------

export const VALID_VERIFICATION_STATUS = new Set<ResearchVerificationStatus>([
  'unverified',
  'needs_review',
  'verified_by_user',
  'disputed',
]);

export const VALID_EVIDENCE_STRENGTH = new Set<ResearchEvidenceStrength>([
  'strong_supporting',
  'well_supported',
  'tentative',
  'unverified',
  'conflicting',
  'insufficient_information',
]);

export const VALID_RESEARCH_ORIGIN = new Set<ResearchSourceOriginKind>([
  'user_import',
  'manual_url',
  'manual_entry',
  'ai_assisted_note',
]);

export function createResearchId(index = 0): string {
  return `res_${Date.now()}_${index}_${Math.random().toString(36).slice(2, 6)}`;
}

export function createDefaultResearchBuddyAccess(): ResearchBuddyAccess {
  return {
    allowRecord: false,
    allowDocuments: false,
    allowImages: false,
    allowNotes: false,
    allowAiEvaluations: false,
  };
}

export function createBlankResearchRecord(
  overrides: Partial<ResearchRecord> = {}
): ResearchRecord {
  const now = Date.now();
  const baseAccess = createDefaultResearchBuddyAccess();
  return {
    id: overrides.id || createResearchId(0),
    title: overrides.title ?? '',
    sourceUrl: overrides.sourceUrl ?? '',
    sourceName:
      overrides.sourceName ??
      (overrides.sourceUrl ? inferPublisherFromUrl(overrides.sourceUrl) : ''),
    sourceType: overrides.sourceType ?? 'article',
    publicationDate: overrides.publicationDate ?? '',
    periodDescribed: overrides.periodDescribed ?? '',
    authorOrCreator: overrides.authorOrCreator ?? '',
    regionContext: overrides.regionContext ?? '',
    subject: overrides.subject ?? '',
    category: overrides.category ?? '',
    folderName: overrides.folderName ?? '',
    tags: overrides.tags ?? [],
    userNotes: overrides.userNotes ?? '',
    originalContent: overrides.originalContent ?? '',
    sourceOriginKind: overrides.sourceOriginKind ?? 'manual_entry',
    attachmentBlob: overrides.attachmentBlob,
    attachmentFileName: overrides.attachmentFileName,
    attachmentMimeType: overrides.attachmentMimeType,
    attachmentSize: overrides.attachmentSize,
    assetId: overrides.assetId,
    contentHash: overrides.contentHash,
    copyrightStatus: overrides.copyrightStatus ?? 'unknown',
    licenseDetails: overrides.licenseDetails ?? '',
    attributionText: overrides.attributionText ?? '',
    usagePermission: overrides.usagePermission ?? 'unknown',
    verificationStatus: overrides.verificationStatus ?? 'unverified',
    evidenceStrength: overrides.evidenceStrength ?? 'unverified',
    aiEvaluation: overrides.aiEvaluation,
    aiCopyrightAssessment: overrides.aiCopyrightAssessment,
    relatedRecordIds: overrides.relatedRecordIds ?? [],
    linkedMessyItemIds: overrides.linkedMessyItemIds ?? [],
    linkedCanvasIds: overrides.linkedCanvasIds ?? [],
    buddyAccess: overrides.buddyAccess
      ? {
          allowRecord: Boolean(overrides.buddyAccess.allowRecord),
          allowDocuments: Boolean(overrides.buddyAccess.allowDocuments),
          allowImages: Boolean(overrides.buddyAccess.allowImages),
          allowNotes: Boolean(overrides.buddyAccess.allowNotes),
          allowAiEvaluations: Boolean(overrides.buddyAccess.allowAiEvaluations),
          buddyOverrides: overrides.buddyAccess.buddyOverrides,
        }
      : baseAccess,
    dateAdded: overrides.dateAdded ?? now,
    updatedAt: overrides.updatedAt ?? now,
    isDeleted: overrides.isDeleted,
    deletedAt: overrides.deletedAt,
    folderPath: overrides.folderPath,
    migrationProvenance: overrides.migrationProvenance,
    migratedExtras: overrides.migratedExtras,
    linkedSourceReferenceId: overrides.linkedSourceReferenceId,
  };
}

/**
 * Parses JSON arrays, CSV tables, Markdown links, or bare URL lists into ResearchRecord objects.
 * Never fabricates verification, copyright, or AI evaluations — all imports default to unverified/opt-out.
 */
export function parseBatchResearchInput(
  rawText: string,
  options: { defaultCategory?: string; defaultFolderName?: string } = {}
): ResearchRecord[] {
  const trimmed = rawText.trim();
  if (!trimmed) return [];

  const defaultCategory = options.defaultCategory?.trim() ?? '';
  const defaultFolderName = options.defaultFolderName?.trim() ?? '';
  const now = Date.now();

  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      const list: unknown[] = Array.isArray(parsed)
        ? parsed
        : typeof parsed === 'object' &&
            parsed !== null &&
            'researchRecords' in parsed &&
            Array.isArray((parsed as { researchRecords: unknown[] }).researchRecords)
          ? (parsed as { researchRecords: unknown[] }).researchRecords
          : typeof parsed === 'object' && parsed !== null
            ? [parsed]
            : [];

      if (list.length > 0) {
        return list
          .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
          .map((item, idx) => {
            const sourceUrl = String(item.sourceUrl ?? item.url ?? '').trim();
            const rawType = String(item.sourceType ?? item.referenceType ?? item.type ?? 'article') as ReferenceType;
            const rawCopy = String(item.copyrightStatus ?? 'unknown') as ReferenceCopyrightStatus;
            const rawPerm = String(item.usagePermission ?? 'unknown') as ReferenceUsagePermission;
            const rawVer = String(item.verificationStatus ?? 'unverified') as ResearchVerificationStatus;
            const rawEv = String(item.evidenceStrength ?? 'unverified') as ResearchEvidenceStrength;
            const rawOrig = String(item.sourceOriginKind ?? 'user_import') as ResearchSourceOriginKind;
            const rawTags = Array.isArray(item.tags)
              ? item.tags.map((tg) => String(tg).trim()).filter(Boolean)
              : typeof item.tags === 'string'
                ? item.tags.split(/[;|]/).map((s) => s.trim()).filter(Boolean)
                : [];

            return createBlankResearchRecord({
              id: createResearchId(idx),
              title: String(item.title ?? '').trim(),
              sourceUrl,
              sourceName:
                String(item.sourceName ?? item.publisherOrPlatform ?? item.publisher ?? '').trim() ||
                (sourceUrl ? inferPublisherFromUrl(sourceUrl) : ''),
              sourceType: VALID_REF_TYPES.has(rawType) ? rawType : 'article',
              publicationDate: String(item.publicationDate ?? item.date ?? '').trim(),
              periodDescribed: String(item.periodDescribed ?? '').trim(),
              authorOrCreator: String(item.authorOrCreator ?? item.creator ?? item.author ?? '').trim(),
              regionContext: String(item.regionContext ?? '').trim(),
              subject: String(item.subject ?? '').trim(),
              category: String(item.category ?? defaultCategory).trim(),
              folderName: String(item.folderName ?? defaultFolderName).trim(),
              tags: rawTags,
              userNotes: String(item.userNotes ?? item.notes ?? '').trim(),
              originalContent: String(item.originalContent ?? item.content ?? item.excerpt ?? '').trim(),
              sourceOriginKind: VALID_RESEARCH_ORIGIN.has(rawOrig) ? rawOrig : 'user_import',
              copyrightStatus: VALID_COPYRIGHT.has(rawCopy) ? rawCopy : 'unknown',
              licenseDetails: String(item.licenseDetails ?? '').trim(),
              attributionText: String(item.attributionText ?? '').trim(),
              usagePermission: VALID_PERMISSION.has(rawPerm) ? rawPerm : 'unknown',
              verificationStatus: VALID_VERIFICATION_STATUS.has(rawVer) ? rawVer : 'unverified',
              evidenceStrength: VALID_EVIDENCE_STRENGTH.has(rawEv) ? rawEv : 'unverified',
              dateAdded: now + idx,
              updatedAt: now + idx,
            });
          });
      }
    } catch {
      // Fall through to CSV/text parser
    }
  }

  const rawLines = trimmed.split(/\r?\n/).filter((l) => l.trim().length > 0);
  const researchCsv = rawLines.length >= 2 && rawLines[0].includes(',') ? parseCsvTable(trimmed) : null;
  if (researchCsv && researchCsv.headers.length >= 2 && researchCsv.rows.length > 0) {
    const header = researchCsv.headers.map((h) => h.toLowerCase());
    if (header.some((h) => h.includes('url') || h === 'title' || h.includes('source'))) {
      const idxOf = (...candidates: string[]) =>
        header.findIndex((h) => candidates.some((c) => h === c || h.includes(c)));
      const titleIdx = idxOf('title', 'name');
      const urlIdx = idxOf('sourceurl', 'url', 'link');
      const sourceNameIdx = idxOf('sourcename', 'publisher', 'platform');
      const authorIdx = idxOf('authororcreator', 'author', 'creator');
      const pubDateIdx = idxOf('publicationdate', 'pubdate', 'date');
      const periodIdx = idxOf('perioddescribed', 'period', 'era');
      const regionIdx = idxOf('regioncontext', 'region');
      const subjectIdx = idxOf('subject', 'topic');
      const catIdx = idxOf('category');
      const folderIdx = idxOf('foldername', 'folder', 'collection');
      const typeIdx = idxOf('sourcetype', 'referencetype', 'type');
      const tagsIdx = idxOf('tags', 'tag');
      const notesIdx = idxOf('usernotes', 'notes', 'note');
      const contentIdx = idxOf('originalcontent', 'content', 'excerpt', 'description');
      const copyIdx = idxOf('copyright');
      const licIdx = idxOf('licensedetails', 'license', 'licence');
      const attrIdx = idxOf('attribution');

      const records: ResearchRecord[] = [];
      for (let r = 0; r < researchCsv.rows.length; r++) {
        const cols = researchCsv.rows[r];
        const get = (i: number) => (i >= 0 && i < cols.length ? cols[i].trim() : '');
        const sourceUrl = get(urlIdx);
        const title = get(titleIdx);
        if (!sourceUrl && !title) continue;
        const rawType = get(typeIdx) as ReferenceType;
        const rawCopy = get(copyIdx) as ReferenceCopyrightStatus;
        records.push(
          createBlankResearchRecord({
            id: createResearchId(r),
            title,
            sourceUrl,
            sourceName: get(sourceNameIdx) || (sourceUrl ? inferPublisherFromUrl(sourceUrl) : ''),
            sourceType: VALID_REF_TYPES.has(rawType) ? rawType : 'website',
            authorOrCreator: get(authorIdx),
            publicationDate: get(pubDateIdx),
            periodDescribed: get(periodIdx),
            regionContext: get(regionIdx),
            subject: get(subjectIdx),
            category: get(catIdx) || defaultCategory,
            folderName: get(folderIdx) || defaultFolderName,
            tags: get(tagsIdx) ? get(tagsIdx).split(/[;|]/).map((s) => s.trim()).filter(Boolean) : [],
            userNotes: get(notesIdx),
            originalContent: get(contentIdx),
            copyrightStatus: VALID_COPYRIGHT.has(rawCopy) ? rawCopy : 'unknown',
            licenseDetails: get(licIdx),
            attributionText: get(attrIdx),
            sourceOriginKind: 'user_import',
            dateAdded: now + r,
            updatedAt: now + r,
          })
        );
      }
      if (records.length > 0) return records;
    }
  }

  // Free-form URL list / Markdown links
  const results: ResearchRecord[] = [];
  const mdLinkRegex = /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g;
  const bareUrlRegex = /https?:\/\/[^\s<>"')\]]+/g;
  let pendingNotes: string[] = [];

  rawLines.forEach((line, idx) => {
    const cleanLine = line.trim();
    const mdMatches = [...cleanLine.matchAll(mdLinkRegex)];
    if (mdMatches.length > 0) {
      mdMatches.forEach((m, mIdx) => {
        results.push(
          createBlankResearchRecord({
            id: createResearchId(idx * 10 + mIdx),
            title: m[1].trim(),
            sourceUrl: m[2].trim(),
            sourceName: inferPublisherFromUrl(m[2].trim()),
            sourceType: /\.(jpe?g|png|webp|gif|svg|avif)(\?|$)/i.test(m[2]) ? 'image' : 'website',
            category: defaultCategory,
            folderName: defaultFolderName,
            userNotes: pendingNotes.join(' ').trim(),
            sourceOriginKind: 'manual_url',
            dateAdded: now + idx,
            updatedAt: now + idx,
          })
        );
      });
      pendingNotes = [];
      return;
    }

    const urlMatches = [...cleanLine.matchAll(bareUrlRegex)];
    if (urlMatches.length > 0) {
      const leftover = cleanLine.replace(bareUrlRegex, '').replace(/^[-*•|:\s]+|[-*•|:\s]+$/g, '').trim();
      urlMatches.forEach((m, uIdx) => {
        const url = m[0].replace(/[.,;]+$/, '');
        results.push(
          createBlankResearchRecord({
            id: createResearchId(idx * 10 + uIdx),
            title: leftover || inferPublisherFromUrl(url),
            sourceUrl: url,
            sourceName: inferPublisherFromUrl(url),
            sourceType: /\.(jpe?g|png|webp|gif|svg|avif)(\?|$)/i.test(url) ? 'image' : 'website',
            category: defaultCategory,
            folderName: defaultFolderName,
            userNotes: pendingNotes.join(' ').trim(),
            sourceOriginKind: 'manual_url',
            dateAdded: now + idx,
            updatedAt: now + idx,
          })
        );
      });
      pendingNotes = [];
    } else {
      pendingNotes.push(cleanLine);
      if (pendingNotes.length > 3) pendingNotes.shift();
    }
  });

  return results;
}

export function exportResearchRecordsToCsv(records: ResearchRecord[]): string {
  const headers = [
    'id',
    'title',
    'sourceUrl',
    'sourceName',
    'sourceType',
    'publicationDate',
    'periodDescribed',
    'authorOrCreator',
    'regionContext',
    'subject',
    'category',
    'folderName',
    'tags',
    'sourceOriginKind',
    'verificationStatus',
    'evidenceStrength',
    'copyrightStatus',
    'usagePermission',
    'licenseDetails',
    'attributionText',
    'userNotes',
    'originalContent',
    'aiReliabilityLabel',
    'aiEvaluationSummary',
    'aiEvaluationModel',
    'aiCopyrightLabel',
    'aiCopyrightSummary',
    'assetId',
    'contentHash',
    'attachmentFileName',
    'dateAdded',
    'updatedAt',
    'isDeleted',
  ];

  const rows = records.map((r) =>
    [
      r.id,
      r.title,
      r.sourceUrl,
      r.sourceName,
      r.sourceType,
      r.publicationDate,
      r.periodDescribed,
      r.authorOrCreator,
      r.regionContext,
      r.subject,
      r.category,
      r.folderName ?? '',
      r.tags.join('; '),
      r.sourceOriginKind,
      r.verificationStatus,
      r.evidenceStrength,
      r.copyrightStatus,
      r.usagePermission,
      r.licenseDetails,
      r.attributionText,
      r.userNotes,
      r.originalContent,
      r.aiEvaluation?.reliabilityLabel ?? '',
      r.aiEvaluation?.summary ?? '',
      r.aiEvaluation?.modelLabel ?? '',
      r.aiCopyrightAssessment?.label ?? '',
      r.aiCopyrightAssessment?.summary ?? '',
      r.assetId ?? '',
      r.contentHash ?? '',
      r.attachmentFileName ?? '',
      new Date(r.dateAdded).toISOString(),
      new Date(r.updatedAt).toISOString(),
      r.isDeleted ? 'true' : '',
    ]
      .map((cell) => escapeCsvCell(cell))
      .join(',')
  );

  return [headers.join(','), ...rows].join('\n');
}

export function exportResearchRecordsToJson(records: ResearchRecord[]): string {
  const serializable = records.map(({ attachmentBlob: _blob, ...rest }) => ({
    ...rest,
    hasLocalAttachmentBlob: Boolean(_blob || rest.assetId),
  }));
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      appName: 'Messy Inspiration',
      exportType: 'research_library',
      researchRecords: serializable,
    },
    null,
    2
  );
}

export function exportResearchRecordsToMarkdown(records: ResearchRecord[]): string {
  const lines: string[] = [
    '# AI Research Library Export',
    '',
    `Exported: ${new Date().toISOString()}`,
    `Records: ${records.length}`,
    '',
    '> Note: Original user-entered data and AI-generated assessments are exported in clearly separated sections.',
    '',
    '---',
    '',
  ];

  records.forEach((r, idx) => {
    lines.push(`## ${idx + 1}. ${r.title || r.attachmentFileName || r.sourceUrl || r.id}`);
    if (r.isDeleted) lines.push('- **Status**: In Trash');
    lines.push(`- **Origin**: ${r.sourceOriginKind}`);
    lines.push(`- **Verification Status (User)**: ${r.verificationStatus}`);
    lines.push(`- **Evidence Strength**: ${r.evidenceStrength}`);
    if (r.sourceUrl) lines.push(`- **Source URL**: ${r.sourceUrl}`);
    if (r.sourceName) lines.push(`- **Source Name**: ${r.sourceName}`);
    if (r.authorOrCreator) lines.push(`- **Author / Creator**: ${r.authorOrCreator}`);
    if (r.publicationDate) lines.push(`- **Publication Date**: ${r.publicationDate}`);
    if (r.periodDescribed) lines.push(`- **Period Described**: ${r.periodDescribed}`);
    if (r.regionContext) lines.push(`- **Region / Context**: ${r.regionContext}`);
    if (r.subject) lines.push(`- **Subject**: ${r.subject}`);
    if (r.category) lines.push(`- **Category**: ${r.category}`);
    if (r.folderName) lines.push(`- **Folder / Collection**: ${r.folderName}`);
    if (r.tags.length > 0) lines.push(`- **Tags**: ${r.tags.join(', ')}`);
    if (r.attachmentFileName) lines.push(`- **Attachment**: ${r.attachmentFileName}`);
    lines.push(`- **Copyright Status**: ${r.copyrightStatus} | **Usage**: ${r.usagePermission}`);
    if (r.licenseDetails) lines.push(`- **License Details**: ${r.licenseDetails}`);
    if (r.attributionText) lines.push(`- **Attribution**: ${r.attributionText}`);

    if (r.userNotes) {
      lines.push('');
      lines.push('### User Notes');
      lines.push(r.userNotes);
    }

    if (r.originalContent) {
      lines.push('');
      lines.push('### Original User-Imported Content');
      lines.push(r.originalContent);
    }

    if (r.aiEvaluation) {
      lines.push('');
      lines.push(`### AI Source Reliability Evaluation (${r.aiEvaluation.modelLabel}, ${new Date(r.aiEvaluation.evaluatedAt).toISOString()})`);
      lines.push(`- **AI Label**: ${r.aiEvaluation.reliabilityLabel}`);
      if (r.aiEvaluation.sourceNature) lines.push(`- **Source Nature**: ${r.aiEvaluation.sourceNature}`);
      lines.push(`- **Summary**: ${r.aiEvaluation.summary}`);
      if (r.aiEvaluation.credibilityNotes) lines.push(`- **Credibility Notes**: ${r.aiEvaluation.credibilityNotes}`);
      if (r.aiEvaluation.conflictsOrCaveats) lines.push(`- **Conflicts / Caveats**: ${r.aiEvaluation.conflictsOrCaveats}`);
      if (r.aiEvaluation.verifiedFacts?.length) {
        lines.push(`- **Verified Facts (from provided text)**: ${r.aiEvaluation.verifiedFacts.join('; ')}`);
      }
      if (r.aiEvaluation.aiInterpretations?.length) {
        lines.push(`- **AI Interpretations**: ${r.aiEvaluation.aiInterpretations.join('; ')}`);
      }
      if (r.aiEvaluation.unknowns?.length) {
        lines.push(`- **Unknowns / Needs Verification**: ${r.aiEvaluation.unknowns.join('; ')}`);
      }
    }

    if (r.aiCopyrightAssessment) {
      lines.push('');
      lines.push(`### AI Copyright / Licensing Assessment (${r.aiCopyrightAssessment.modelLabel}, ${new Date(r.aiCopyrightAssessment.evaluatedAt).toISOString()})`);
      lines.push(`- **AI Label**: ${r.aiCopyrightAssessment.label}`);
      lines.push(`- **Summary**: ${r.aiCopyrightAssessment.summary}`);
      if (r.aiCopyrightAssessment.attributionNotes) lines.push(`- **Attribution Notes**: ${r.aiCopyrightAssessment.attributionNotes}`);
      if (r.aiCopyrightAssessment.restrictionWarnings) lines.push(`- **Restrictions**: ${r.aiCopyrightAssessment.restrictionWarnings}`);
    }

    lines.push('');
  });

  return lines.join('\n').trim() + '\n';
}

export interface LinkCheckOutcome {
  checked: boolean;
  status: ReferenceLinkStatus;
  checkedAt?: number;
  detail?: string;
}

/**
 * Checks a saved URL when online without ever deleting or modifying the stored URL.
 * Immediately returns `{ checked: false }` when offline so offline links are never
 * falsely marked as checked.
 */
export async function checkSourceUrlAvailability(
  url: string,
  previousStatus: ReferenceLinkStatus = 'not_checked'
): Promise<LinkCheckOutcome> {
  const trimmed = url.trim();
  if (!trimmed) {
    return { checked: false, status: previousStatus };
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { checked: false, status: previousStatus };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return {
        checked: true,
        status: 'check_failed',
        checkedAt: Date.now(),
        detail: 'Unsupported URL scheme',
      };
    }
  } catch {
    return {
      checked: true,
      status: 'check_failed',
      checkedAt: Date.now(),
      detail: 'Invalid URL format',
    };
  }

  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), 6500);

  try {
    let res = await fetch(parsed.toString(), {
      method: 'HEAD',
      mode: 'cors',
      redirect: 'follow',
      signal: controller.signal,
    });
    if (res.status === 405) {
      res = await fetch(parsed.toString(), {
        method: 'GET',
        mode: 'cors',
        redirect: 'follow',
        signal: controller.signal,
      });
    }
    const now = Date.now();
    if (res.redirected) {
      return {
        checked: true,
        status: 'redirected',
        checkedAt: now,
        detail: `HTTP ${res.status} → ${res.url}`,
      };
    }
    if (res.ok) {
      return {
        checked: true,
        status: 'available',
        checkedAt: now,
        detail: `HTTP ${res.status}`,
      };
    }
    return {
      checked: true,
      status: 'unavailable',
      checkedAt: now,
      detail: `HTTP ${res.status}`,
    };
  } catch {
    // Distinguish CORS restriction from hard network failure with a no-cors probe
    try {
      await fetch(parsed.toString(), {
        method: 'GET',
        mode: 'no-cors',
        signal: controller.signal,
      });
      return {
        checked: true,
        status: 'check_failed',
        checkedAt: Date.now(),
        detail: 'Host blocked browser CORS status verification (URL preserved)',
      };
    } catch {
      return {
        checked: true,
        status: 'unavailable',
        checkedAt: Date.now(),
        detail: 'Unreachable or timed out',
      };
    }
  } finally {
    globalThis.clearTimeout(timer);
  }
}
