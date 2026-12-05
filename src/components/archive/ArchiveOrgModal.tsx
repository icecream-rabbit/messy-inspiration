import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Folder,
  FolderKanban,
  Pencil,
  Plus,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext';
import {
  ArchiveFolder,
  ArchiveProject,
  ArchiveRecord,
  ArchiveTag,
} from '../../types/models';

const TAG_PALETTE = [
  '#2F5E4E',
  '#4C6473',
  '#8C6D3F',
  '#7E5468',
  '#5A6B47',
  '#6E6C66',
];

interface ArchiveOrgModalProps {
  records: ArchiveRecord[];
  projects: ArchiveProject[];
  folders: ArchiveFolder[];
  tags: ArchiveTag[];
  initialTab?: 'projects' | 'folders' | 'tags';
  onCreateProject: (name: string) => void;
  onRenameProject: (id: string, name: string) => void;
  onDeleteProject: (id: string, moveToProjectId: string | null) => void;
  onCreateFolder: (name: string, projectId: string | null) => void;
  onRenameFolder: (id: string, name: string) => void;
  onDeleteFolder: (id: string) => void;
  onCreateTag: (name: string) => void;
  onRenameTag: (id: string, name: string) => void;
  onDeleteTag: (id: string) => void;
  onClose: () => void;
}

export const ArchiveOrgModal: React.FC<ArchiveOrgModalProps> = ({
  records,
  projects,
  folders,
  tags,
  initialTab = 'projects',
  onCreateProject,
  onRenameProject,
  onDeleteProject,
  onCreateFolder,
  onRenameFolder,
  onDeleteFolder,
  onCreateTag,
  onRenameTag,
  onDeleteTag,
  onClose,
}) => {
  const { t } = useI18n();
  const org = t.archive.org;

  const [activeTab, setActiveTab] = useState<'projects' | 'folders' | 'tags'>(
    initialTab
  );

  // Create inputs
  const [newProjectName, setNewProjectName] = useState('');
  const [newFolderName, setNewFolderName] = useState('');
  const [newFolderProjectId, setNewFolderProjectId] = useState<string>('');
  const [newTagName, setNewTagName] = useState('');

  // Inline rename states
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');

  // Safe delete confirmations
  const [deleteProjectTarget, setDeleteProjectTarget] =
    useState<ArchiveProject | null>(null);
  const [moveTargetProjectId, setMoveTargetProjectId] = useState<string>('');
  const [deleteFolderTarget, setDeleteFolderTarget] =
    useState<ArchiveFolder | null>(null);
  const [deleteTagTarget, setDeleteTagTarget] = useState<ArchiveTag | null>(
    null
  );

  const counts = useMemo(() => {
    const projectCounts = new Map<string, number>();
    const folderCounts = new Map<string, number>();
    const tagCounts = new Map<string, number>();

    for (const rec of records) {
      if (rec.projectId) {
        projectCounts.set(
          rec.projectId,
          (projectCounts.get(rec.projectId) ?? 0) + 1
        );
      }
      if (rec.folderId) {
        folderCounts.set(
          rec.folderId,
          (folderCounts.get(rec.folderId) ?? 0) + 1
        );
      }
      for (const tid of rec.tagIds ?? []) {
        tagCounts.set(tid, (tagCounts.get(tid) ?? 0) + 1);
      }
    }
    return { projectCounts, folderCounts, tagCounts };
  }, [records]);

  const projectById = useMemo(
    () => new Map(projects.map((p) => [p.id, p])),
    [projects]
  );

  const startRename = (id: string, currentName: string) => {
    setEditingId(id);
    setEditingName(currentName);
  };

  const commitRename = (type: 'project' | 'folder' | 'tag', id: string) => {
    const trimmed = editingName.trim();
    if (!trimmed) return;
    if (type === 'project') onRenameProject(id, trimmed);
    else if (type === 'folder') onRenameFolder(id, trimmed);
    else onRenameTag(id, trimmed);
    setEditingId(null);
    setEditingName('');
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="archive-org-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl max-h-[88vh] flex flex-col rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/15 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 sm:px-5 py-4 border-b border-[#1E1F1C]/10 dark:border-white/10 flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0 flex-1">
            <h3
              id="archive-org-modal-title"
              className="text-base font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] break-words"
            >
              {org.managerTitle}
            </h3>
            <p className="text-xs text-[#6E6C66] dark:text-[#9D9A93] mt-1 leading-relaxed break-words">
              {org.managerDesc}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.archive.closeImportAria}
            className="p-2 -mr-1 rounded-md text-[#5D5B55] dark:text-[#A8A49B] hover:text-[#1E1F1C] dark:hover:text-white cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Category Tabs */}
        <div className="px-4 sm:px-5 pt-3 pb-2 border-b border-[#1E1F1C]/8 dark:border-white/10 shrink-0">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-[#EFECE5] dark:bg-[#171816]">
            <button
              type="button"
              onClick={() => {
                setActiveTab('projects');
                setEditingId(null);
              }}
              className={`flex-1 flex items-center justify-center gap-1.5 py-2 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                activeTab === 'projects'
                  ? 'bg-white dark:bg-[#2A2C29] text-[#1E1F1C] dark:text-[#ECEAE4] shadow-xs'
                  : 'text-[#5D5B55] dark:text-[#9D9A93]'
              }`}
            >
              <FolderKanban className="w-3.5 h-3.5" />
              <span>
                {org.projectsTab} ({projects.length})
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('folders');
                setEditingId(null);
              }}
              className={`flex-1 flex items-center justify-center gap-1.5 py-2 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                activeTab === 'folders'
                  ? 'bg-white dark:bg-[#2A2C29] text-[#1E1F1C] dark:text-[#ECEAE4] shadow-xs'
                  : 'text-[#5D5B55] dark:text-[#9D9A93]'
              }`}
            >
              <Folder className="w-3.5 h-3.5" />
              <span>
                {org.foldersTab} ({folders.length})
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('tags');
                setEditingId(null);
              }}
              className={`flex-1 flex items-center justify-center gap-1.5 py-2 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                activeTab === 'tags'
                  ? 'bg-white dark:bg-[#2A2C29] text-[#1E1F1C] dark:text-[#ECEAE4] shadow-xs'
                  : 'text-[#5D5B55] dark:text-[#9D9A93]'
              }`}
            >
              <Tag className="w-3.5 h-3.5" />
              <span>
                {org.tagsTab} ({tags.length})
              </span>
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-4">
          {/* PROJECTS TAB */}
          {activeTab === 'projects' && (
            <>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const name = newProjectName.trim();
                  if (!name) return;
                  onCreateProject(name);
                  setNewProjectName('');
                }}
                className="flex flex-col sm:flex-row gap-2"
              >
                <input
                  type="text"
                  value={newProjectName}
                  onChange={(e) => setNewProjectName(e.target.value)}
                  placeholder={org.newProjectPlaceholder}
                  className="flex-1 min-w-0 px-3 py-2 text-xs rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4] focus:outline-none focus:border-[#2F5E4E]"
                />
                <button
                  type="submit"
                  disabled={!newProjectName.trim()}
                  className="flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-[#2F5E4E] hover:bg-[#264D40] text-white disabled:opacity-40 cursor-pointer shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{org.createBtn}</span>
                </button>
              </form>

              {deleteProjectTarget && (
                <div className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 p-4 space-y-3 text-xs">
                  <div className="flex items-start gap-2 text-amber-950 dark:text-amber-100 font-semibold">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700 dark:text-amber-400" />
                    <span className="break-words">
                      {org.deleteProjectTitle(deleteProjectTarget.name)}
                    </span>
                  </div>
                  <p className="text-amber-900 dark:text-amber-200 leading-relaxed break-words">
                    {org.deleteProjectSafeNote(
                      counts.projectCounts.get(deleteProjectTarget.id) ?? 0
                    )}
                  </p>
                  <div className="space-y-2">
                    <label className="flex items-center gap-2 cursor-pointer text-[#1E1F1C] dark:text-[#ECEAE4]">
                      <input
                        type="radio"
                        name="delete-project-move"
                        checked={moveTargetProjectId === ''}
                        onChange={() => setMoveTargetProjectId('')}
                        className="accent-[#2F5E4E]"
                      />
                      <span>{org.deleteProjectMoveUngrouped}</span>
                    </label>
                    {projects.some((p) => p.id !== deleteProjectTarget.id) && (
                      <div className="space-y-1.5">
                        <label className="flex items-center gap-2 cursor-pointer text-[#1E1F1C] dark:text-[#ECEAE4]">
                          <input
                            type="radio"
                            name="delete-project-move"
                            checked={moveTargetProjectId !== ''}
                            onChange={() => {
                              const firstOther = projects.find(
                                (p) => p.id !== deleteProjectTarget.id
                              );
                              if (firstOther)
                                setMoveTargetProjectId(firstOther.id);
                            }}
                            className="accent-[#2F5E4E]"
                          />
                          <span>{org.deleteProjectMoveTarget}</span>
                        </label>
                        {moveTargetProjectId !== '' && (
                          <select
                            value={moveTargetProjectId}
                            onChange={(e) =>
                              setMoveTargetProjectId(e.target.value)
                            }
                            className="w-full px-2.5 py-1.5 rounded-md bg-white dark:bg-[#171816] border border-[#1E1F1C]/15 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4]"
                          >
                            {projects
                              .filter((p) => p.id !== deleteProjectTarget.id)
                              .map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.name}
                                </option>
                              ))}
                          </select>
                        )}
                      </div>
                    )}
                  </div>
                  <div className="flex flex-wrap justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setDeleteProjectTarget(null);
                        setMoveTargetProjectId('');
                      }}
                      className="px-3 py-1.5 rounded-md bg-white dark:bg-[#1C1D1B] border border-[#1E1F1C]/12 dark:border-white/15 text-[#4F4D47] dark:text-[#C2BEB5] cursor-pointer"
                    >
                      {org.cancelBtn}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onDeleteProject(
                          deleteProjectTarget.id,
                          moveTargetProjectId || null
                        );
                        setDeleteProjectTarget(null);
                        setMoveTargetProjectId('');
                      }}
                      className="px-3 py-1.5 rounded-md bg-red-700 hover:bg-red-800 text-white font-medium cursor-pointer"
                    >
                      {org.deleteProjectConfirmBtn}
                    </button>
                  </div>
                </div>
              )}

              {projects.length === 0 ? (
                <p className="text-xs text-[#6E6C66] dark:text-[#9D9A93] py-6 text-center break-words">
                  {org.noProjectsYet}
                </p>
              ) : (
                <div className="divide-y divide-[#1E1F1C]/8 dark:divide-white/10 rounded-lg border border-[#1E1F1C]/10 dark:border-white/10 bg-[#FAF9F5] dark:bg-[#171816]">
                  {projects.map((proj) => {
                    const isEditing = editingId === proj.id;
                    const count = counts.projectCounts.get(proj.id) ?? 0;
                    return (
                      <div
                        key={proj.id}
                        className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2"
                      >
                        {isEditing ? (
                          <div className="flex-1 min-w-0 flex items-center gap-1.5">
                            <input
                              type="text"
                              value={editingName}
                              onChange={(e) => setEditingName(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  commitRename('project', proj.id);
                                }
                              }}
                              className="flex-1 min-w-0 px-2.5 py-1.5 text-xs rounded bg-white dark:bg-[#232421] border border-[#2F5E4E] text-[#1E1F1C] dark:text-[#ECEAE4] focus:outline-none"
                              autoFocus
                            />
                            <button
                              type="button"
                              onClick={() => commitRename('project', proj.id)}
                              className="p-1.5 rounded bg-[#2F5E4E] text-white cursor-pointer shrink-0"
                              aria-label={org.saveBtn}
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="p-1.5 rounded bg-[#EFECE5] dark:bg-[#2A2C29] text-[#5D5B55] cursor-pointer shrink-0"
                              aria-label={org.cancelBtn}
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <>
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] wrap-anywhere">
                                {proj.name}
                              </div>
                              <div className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93] font-tabular">
                                {org.countConversations(count)}
                              </div>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => startRename(proj.id, proj.name)}
                                aria-label={org.renameBtn}
                                title={org.renameBtn}
                                className="p-1.5 rounded text-[#5D5B55] dark:text-[#A8A49B] hover:bg-[#EFECE5] dark:hover:bg-white/10 cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setDeleteProjectTarget(proj);
                                  setMoveTargetProjectId('');
                                }}
                                aria-label={org.deleteBtn}
                                title={org.deleteBtn}
                                className="p-1.5 rounded text-[#5D5B55] dark:text-[#A8A49B] hover:text-red-700 dark:hover:text-red-400 hover:bg-red-500/10 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}

          {/* FOLDERS TAB */}
          {activeTab === 'folders' && (
            <>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const name = newFolderName.trim();
                  if (!name) return;
                  onCreateFolder(name, newFolderProjectId || null);
                  setNewFolderName('');
                }}
                className="space-y-2"
              >
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={newFolderName}
                    onChange={(e) => setNewFolderName(e.target.value)}
                    placeholder={org.newFolderPlaceholder}
                    className="flex-1 min-w-0 px-3 py-2 text-xs rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4] focus:outline-none focus:border-[#2F5E4E]"
                  />
                  <button
                    type="submit"
                    disabled={!newFolderName.trim()}
                    className="flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-[#2F5E4E] hover:bg-[#264D40] text-white disabled:opacity-40 cursor-pointer shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{org.createBtn}</span>
                  </button>
                </div>
                {projects.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="text-[#6E6C66] dark:text-[#9D9A93]">
                      {org.folderProjectScopeLabel}
                    </span>
                    <select
                      value={newFolderProjectId}
                      onChange={(e) => setNewFolderProjectId(e.target.value)}
                      className="px-2.5 py-1.5 text-xs rounded-md bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4] max-w-full"
                    >
                      <option value="">{org.topLevelFolderOption}</option>
                      {projects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </form>

              {deleteFolderTarget && (
                <div className="rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 p-3.5 space-y-2.5 text-xs">
                  <p className="text-amber-950 dark:text-amber-100 break-words">
                    {org.deleteFolderConfirm(
                      deleteFolderTarget.name,
                      counts.folderCounts.get(deleteFolderTarget.id) ?? 0
                    )}
                  </p>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setDeleteFolderTarget(null)}
                      className="px-3 py-1.5 rounded bg-white dark:bg-[#1C1D1B] border border-[#1E1F1C]/12 text-[#4F4D47] cursor-pointer"
                    >
                      {org.cancelBtn}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onDeleteFolder(deleteFolderTarget.id);
                        setDeleteFolderTarget(null);
                      }}
                      className="px-3 py-1.5 rounded bg-red-700 text-white cursor-pointer"
                    >
                      {org.deleteBtn}
                    </button>
                  </div>
                </div>
              )}

              {folders.length === 0 ? (
                <p className="text-xs text-[#6E6C66] dark:text-[#9D9A93] py-6 text-center break-words">
                  {org.noFoldersYet}
                </p>
              ) : (
                <div className="divide-y divide-[#1E1F1C]/8 dark:divide-white/10 rounded-lg border border-[#1E1F1C]/10 dark:border-white/10 bg-[#FAF9F5] dark:bg-[#171816]">
                  {folders.map((folder) => {
                    const isEditing = editingId === folder.id;
                    const count = counts.folderCounts.get(folder.id) ?? 0;
                    const parentProject = folder.projectId
                      ? projectById.get(folder.projectId)
                      : null;
                    return (
                      <div
                        key={folder.id}
                        className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2"
                      >
                        {isEditing ? (
                          <div className="flex-1 min-w-0 flex items-center gap-1.5">
                            <input
                              type="text"
                              value={editingName}
                              onChange={(e) => setEditingName(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  commitRename('folder', folder.id);
                                }
                              }}
                              className="flex-1 min-w-0 px-2.5 py-1.5 text-xs rounded bg-white dark:bg-[#232421] border border-[#2F5E4E] text-[#1E1F1C] dark:text-[#ECEAE4] focus:outline-none"
                              autoFocus
                            />
                            <button
                              type="button"
                              onClick={() => commitRename('folder', folder.id)}
                              className="p-1.5 rounded bg-[#2F5E4E] text-white cursor-pointer shrink-0"
                              aria-label={org.saveBtn}
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="p-1.5 rounded bg-[#EFECE5] dark:bg-[#2A2C29] text-[#5D5B55] cursor-pointer shrink-0"
                              aria-label={org.cancelBtn}
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <>
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] wrap-anywhere">
                                {folder.name}
                              </div>
                              <div className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93] font-tabular">
                                {org.countConversations(count)}
                                {parentProject
                                  ? ` · ${org.projectBadge(parentProject.name)}`
                                  : ''}
                              </div>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() =>
                                  startRename(folder.id, folder.name)
                                }
                                aria-label={org.renameBtn}
                                className="p-1.5 rounded text-[#5D5B55] dark:text-[#A8A49B] hover:bg-[#EFECE5] dark:hover:bg-white/10 cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteFolderTarget(folder)}
                                aria-label={org.deleteBtn}
                                className="p-1.5 rounded text-[#5D5B55] dark:text-[#A8A49B] hover:text-red-700 dark:hover:text-red-400 hover:bg-red-500/10 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}

          {/* TAGS TAB */}
          {activeTab === 'tags' && (
            <>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const name = newTagName.trim().replace(/^#/, '');
                  if (!name) return;
                  onCreateTag(name);
                  setNewTagName('');
                }}
                className="flex flex-col sm:flex-row gap-2"
              >
                <input
                  type="text"
                  value={newTagName}
                  onChange={(e) => setNewTagName(e.target.value)}
                  placeholder={org.newTagPlaceholder}
                  className="flex-1 min-w-0 px-3 py-2 text-xs rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4] focus:outline-none focus:border-[#2F5E4E]"
                />
                <button
                  type="submit"
                  disabled={!newTagName.trim()}
                  className="flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-[#2F5E4E] hover:bg-[#264D40] text-white disabled:opacity-40 cursor-pointer shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{org.createBtn}</span>
                </button>
              </form>

              {deleteTagTarget && (
                <div className="rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 p-3.5 space-y-2.5 text-xs">
                  <p className="text-amber-950 dark:text-amber-100 break-words">
                    {org.deleteTagConfirm(
                      deleteTagTarget.name,
                      counts.tagCounts.get(deleteTagTarget.id) ?? 0
                    )}
                  </p>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setDeleteTagTarget(null)}
                      className="px-3 py-1.5 rounded bg-white dark:bg-[#1C1D1B] border border-[#1E1F1C]/12 text-[#4F4D47] cursor-pointer"
                    >
                      {org.cancelBtn}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onDeleteTag(deleteTagTarget.id);
                        setDeleteTagTarget(null);
                      }}
                      className="px-3 py-1.5 rounded bg-red-700 text-white cursor-pointer"
                    >
                      {org.deleteBtn}
                    </button>
                  </div>
                </div>
              )}

              {tags.length === 0 ? (
                <p className="text-xs text-[#6E6C66] dark:text-[#9D9A93] py-6 text-center break-words">
                  {org.noTagsYet}
                </p>
              ) : (
                <div className="divide-y divide-[#1E1F1C]/8 dark:divide-white/10 rounded-lg border border-[#1E1F1C]/10 dark:border-white/10 bg-[#FAF9F5] dark:bg-[#171816]">
                  {tags.map((tg, idx) => {
                    const isEditing = editingId === tg.id;
                    const count = counts.tagCounts.get(tg.id) ?? 0;
                    const dotColor =
                      tg.color ?? TAG_PALETTE[idx % TAG_PALETTE.length];
                    return (
                      <div
                        key={tg.id}
                        className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2"
                      >
                        {isEditing ? (
                          <div className="flex-1 min-w-0 flex items-center gap-1.5">
                            <input
                              type="text"
                              value={editingName}
                              onChange={(e) => setEditingName(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  commitRename('tag', tg.id);
                                }
                              }}
                              className="flex-1 min-w-0 px-2.5 py-1.5 text-xs rounded bg-white dark:bg-[#232421] border border-[#2F5E4E] text-[#1E1F1C] dark:text-[#ECEAE4] focus:outline-none"
                              autoFocus
                            />
                            <button
                              type="button"
                              onClick={() => commitRename('tag', tg.id)}
                              className="p-1.5 rounded bg-[#2F5E4E] text-white cursor-pointer shrink-0"
                              aria-label={org.saveBtn}
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="p-1.5 rounded bg-[#EFECE5] dark:bg-[#2A2C29] text-[#5D5B55] cursor-pointer shrink-0"
                              aria-label={org.cancelBtn}
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <>
                            <div className="min-w-0 flex-1 flex items-center gap-2">
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: dotColor }}
                              />
                              <div className="min-w-0 flex-1">
                                <div className="text-xs font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] wrap-anywhere">
                                  #{tg.name}
                                </div>
                                <div className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93] font-tabular">
                                  {org.countConversations(count)}
                                </div>
                              </div>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => startRename(tg.id, tg.name)}
                                aria-label={org.renameBtn}
                                className="p-1.5 rounded text-[#5D5B55] dark:text-[#A8A49B] hover:bg-[#EFECE5] dark:hover:bg-white/10 cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteTagTarget(tg)}
                                aria-label={org.deleteBtn}
                                className="p-1.5 rounded text-[#5D5B55] dark:text-[#A8A49B] hover:text-red-700 dark:hover:text-red-400 hover:bg-red-500/10 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
