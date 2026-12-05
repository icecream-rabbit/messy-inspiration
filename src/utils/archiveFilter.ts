import {
  ArchiveFolder,
  ArchiveProject,
  ArchiveRecord,
  ArchiveTag,
} from '../types/models';

export interface ArchiveFilterCriteria {
  searchQuery: string;
  statusMode: 'all' | 'starred' | 'archived';
  projectFilter: string; // 'all' | 'ungrouped' | projectId
  folderFilter: string; // 'all' | 'unfiled' | folderId
  tagIds: string[]; // record must contain ALL selected tagIds
  platformLabels?: Record<string, string>;
  projectsById?: Map<string, ArchiveProject>;
  foldersById?: Map<string, ArchiveFolder>;
  tagsById?: Map<string, ArchiveTag>;
}

/**
 * Pure, fast filter for AI Conversation Archive records.
 * Evaluates lightweight metadata & status predicates before scanning full transcripts
 * so searching/filtering thousands of records stays snappy.
 */
export function filterArchiveRecords(
  records: ArchiveRecord[],
  criteria: ArchiveFilterCriteria
): ArchiveRecord[] {
  const q = criteria.searchQuery.trim().toLowerCase();

  return records.filter((rec) => {
    if (criteria.statusMode === 'starred' && !rec.isStarred) return false;
    if (criteria.statusMode === 'archived' && !rec.isArchived) return false;
    if (criteria.statusMode === 'all' && rec.isArchived) return false;

    if (criteria.projectFilter === 'ungrouped') {
      if (rec.projectId) return false;
    } else if (criteria.projectFilter !== 'all') {
      if (rec.projectId !== criteria.projectFilter) return false;
    }

    if (criteria.folderFilter === 'unfiled') {
      if (rec.folderId) return false;
    } else if (criteria.folderFilter !== 'all') {
      if (rec.folderId !== criteria.folderFilter) return false;
    }

    if (criteria.tagIds.length > 0) {
      const recTags = rec.tagIds ?? [];
      for (const reqTag of criteria.tagIds) {
        if (!recTags.includes(reqTag)) return false;
      }
    }

    if (!q) return true;

    const title = (rec.editedTitle ?? rec.title).toLowerCase();
    if (title.includes(q)) return true;

    if ((rec.userNotes ?? '').toLowerCase().includes(q)) return true;

    const platLabel = criteria.platformLabels?.[rec.sourcePlatform ?? 'other'];
    if (platLabel && platLabel.toLowerCase().includes(q)) return true;

    if (rec.projectId && criteria.projectsById) {
      const pName = criteria.projectsById.get(rec.projectId)?.name.toLowerCase();
      if (pName && pName.includes(q)) return true;
    }

    if (rec.folderId && criteria.foldersById) {
      const fName = criteria.foldersById.get(rec.folderId)?.name.toLowerCase();
      if (fName && fName.includes(q)) return true;
    }

    if (rec.tagIds?.length && criteria.tagsById) {
      for (const tid of rec.tagIds) {
        const tName = criteria.tagsById.get(tid)?.name.toLowerCase();
        if (tName && tName.includes(q)) return true;
      }
    }

    for (const m of rec.rawMessages) {
      if (m.content.toLowerCase().includes(q)) return true;
    }
    if (rec.editedMessages) {
      for (const m of rec.editedMessages) {
        if (m.content.toLowerCase().includes(q)) return true;
      }
    }

    return false;
  });
}
