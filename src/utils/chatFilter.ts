import { ChatFolder, ChatTag, ChatThread } from '../types/models';

export interface ChatFilterCriteria {
  searchQuery: string;
  folderFilter: string; // 'all' | 'ungrouped' | folderId
  tagIds: string[]; // thread must contain ALL selected tagIds
  foldersById?: Map<string, ChatFolder>;
  tagsById?: Map<string, ChatTag>;
}

/**
 * Pure, responsive filter for Chat with Buddies threads.
 * Checks lightweight folder & tag predicates before scanning message transcripts,
 * and never mutates or duplicates existing thread records.
 */
export function filterChatThreads(
  threads: ChatThread[],
  criteria: ChatFilterCriteria
): ChatThread[] {
  const q = criteria.searchQuery.trim().toLowerCase();

  return threads.filter((thread) => {
    if (criteria.folderFilter === 'ungrouped') {
      if (thread.folderId) return false;
    } else if (criteria.folderFilter !== 'all') {
      if (thread.folderId !== criteria.folderFilter) return false;
    }

    if (criteria.tagIds.length > 0) {
      const assigned = thread.tagIds ?? [];
      for (const reqTag of criteria.tagIds) {
        if (!assigned.includes(reqTag)) return false;
      }
    }

    if (!q) return true;

    if (thread.title.toLowerCase().includes(q)) return true;

    if (thread.folderId && criteria.foldersById) {
      const fName = criteria.foldersById.get(thread.folderId)?.name.toLowerCase();
      if (fName && fName.includes(q)) return true;
    }

    if (thread.tagIds?.length && criteria.tagsById) {
      for (const tid of thread.tagIds) {
        const tName = criteria.tagsById.get(tid)?.name.toLowerCase();
        if (tName && tName.includes(q)) return true;
      }
    }

    for (const msg of thread.messages) {
      if (msg.content.toLowerCase().includes(q)) return true;
    }

    return false;
  });
}
