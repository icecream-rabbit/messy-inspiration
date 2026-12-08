import {
  ReferenceAttributionRequirement,
  ReferenceCommercialUse,
  ReferenceCopyrightStatus,
  ReferenceLinkStatus,
  ReferenceType,
  ReferenceUsagePermission,
  SourceReferenceRecord,
} from '../types/models';

const VALID_REF_TYPES = new Set<ReferenceType>([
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

const VALID_COPYRIGHT = new Set<ReferenceCopyrightStatus>([
  'unknown',
  'public_domain',
  'copyrighted',
  'creative_commons',
  'needs_verification',
]);

const VALID_PERMISSION = new Set<ReferenceUsagePermission>([
  'personal_reference_only',
  'personal_use',
  'educational_use',
  'licensed_use',
  'permission_required',
  'restricted',
  'unknown',
]);

const VALID_COMMERCIAL = new Set<ReferenceCommercialUse>([
  'allowed',
  'not_allowed',
  'requires_permission',
  'unknown',
]);

const VALID_ATTRIBUTION = new Set<ReferenceAttributionRequirement>([
  'required',
  'not_required',
  'unknown',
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
    linkedMessyItemIds: overrides.linkedMessyItemIds ?? [],
    linkedCanvasIds: overrides.linkedCanvasIds ?? [],
  };
}

function parseCsvRow(line: string): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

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

  // 2. CSV detection (header row containing title/url/sourceUrl)
  const rawLines = trimmed.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (rawLines.length >= 2 && rawLines[0].includes(',')) {
    const header = parseCsvRow(rawLines[0]).map((h) => h.toLowerCase());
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
      for (let r = 1; r < rawLines.length; r++) {
        const cols = parseCsvRow(rawLines[r]);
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
    'category',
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
      r.category,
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
    ]
      .map((cell) => escapeCsvCell(cell))
      .join(',')
  );

  return [headers.join(','), ...rows].join('\n');
}

export function exportReferencesToJson(records: SourceReferenceRecord[]): string {
  const serializable = records.map(({ imageBlob: _blob, ...rest }) => ({
    ...rest,
    hasLocalImageBlob: Boolean(_blob),
  }));
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      appName: 'Messy Inspiration',
      sourceReferences: serializable,
    },
    null,
    2
  );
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
