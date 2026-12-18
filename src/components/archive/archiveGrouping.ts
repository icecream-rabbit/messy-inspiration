import {
  ArchiveFolder,
  ArchiveProject,
  ArchiveRecord,
} from '../../types/models';

export interface ArchiveSidebarFolderGroup {
  folder: ArchiveFolder | null;
  records: ArchiveRecord[];
}

export interface ArchiveSidebarProjectGroup {
  key: string;
  project: ArchiveProject | null;
  totalCount: number;
  folderGroups: ArchiveSidebarFolderGroup[];
  directRecords: ArchiveRecord[];
}

/**
 * Pure helper that structures filtered/visible archive records into
 * Project -> Folder -> Conversations sections plus an Unassigned section.
 *
 * - Preserves manual & imported Projects and Folder hierarchy.
 * - Never drops conversations with stale/missing folder or project IDs
 *   (falls back cleanly to direct project list or Unassigned).
 * - Orders Project groups by most recent matching activity (then project list order),
 *   keeping Unassigned at the end when named Projects are present.
 */
export function buildArchiveSidebarGroups(params: {
  records: ArchiveRecord[];
  projects: ArchiveProject[];
  folders: ArchiveFolder[];
}): ArchiveSidebarProjectGroup[] {
  const { records, projects, folders } = params;
  if (records.length === 0) return [];

  const projectsById = new Map(projects.map((p) => [p.id, p]));
  const foldersById = new Map(folders.map((f) => [f.id, f]));

  const bucketMap = new Map<
    string,
    {
      project: ArchiveProject | null;
      latestTs: number;
      records: ArchiveRecord[];
    }
  >();

  for (const rec of records) {
    const project = rec.projectId ? projectsById.get(rec.projectId) ?? null : null;
    const key = project ? project.id : '__unassigned__';
    let bucket = bucketMap.get(key);
    if (!bucket) {
      bucket = {
        project,
        latestTs: rec.createdAt,
        records: [],
      };
      bucketMap.set(key, bucket);
    } else if (rec.createdAt > bucket.latestTs) {
      bucket.latestTs = rec.createdAt;
    }
    bucket.records.push(rec);
  }

  const projectOrderIndex = new Map(projects.map((p, idx) => [p.id, idx]));

  const sortedBuckets = Array.from(bucketMap.entries()).sort(
    ([keyA, a], [keyB, b]) => {
      if (keyA === '__unassigned__' && keyB !== '__unassigned__') return 1;
      if (keyB === '__unassigned__' && keyA !== '__unassigned__') return -1;
      if (b.latestTs !== a.latestTs) return b.latestTs - a.latestTs;
      return (
        (projectOrderIndex.get(keyA) ?? 0) - (projectOrderIndex.get(keyB) ?? 0)
      );
    }
  );

  return sortedBuckets.map(([key, bucket]) => {
    const folderRecordMap = new Map<string, ArchiveRecord[]>();
    const directRecords: ArchiveRecord[] = [];

    for (const rec of bucket.records) {
      const folder = rec.folderId ? foldersById.get(rec.folderId) : undefined;
      // Only nest under folder if folder exists and either belongs to this project or is shared/unscoped
      const folderBelongsHere =
        folder &&
        (!bucket.project ||
          !folder.projectId ||
          folder.projectId === bucket.project.id);

      if (folder && folderBelongsHere) {
        const list = folderRecordMap.get(folder.id);
        if (list) {
          list.push(rec);
        } else {
          folderRecordMap.set(folder.id, [rec]);
        }
      } else {
        directRecords.push(rec);
      }
    }

    const folderGroups: ArchiveSidebarFolderGroup[] = Array.from(
      folderRecordMap.entries()
    ).map(([folderId, recs]) => ({
      folder: foldersById.get(folderId) ?? null,
      records: recs,
    }));

    return {
      key,
      project: bucket.project,
      totalCount: bucket.records.length,
      folderGroups,
      directRecords,
    };
  });
}
