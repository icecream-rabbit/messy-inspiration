import React, { useMemo, useState } from 'react';
import { EyeOff, MessageSquarePlus, Pencil, Shield, Trash2 } from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext';
import {
  AiConnectionProfile,
  AnnotationCategory,
  AnnotationTargetKind,
  AnnotationVisibilityMode,
  ContentStatus,
  MessageAnnotation,
} from '../../types/models';
import { DEFAULT_BUDDY_ID } from '../../services/buddyContextService';

interface MessageAnnotationsBlockProps {
  targetKind: AnnotationTargetKind;
  containerId: string;
  messageId: string;
  parentMessageAuthorised: boolean;
  annotations: MessageAnnotation[];
  aiConnections: AiConnectionProfile[];
  onSaveAnnotation: (ann: MessageAnnotation) => void;
  onDeleteAnnotation: (id: string) => void;
  compact?: boolean;
}

const CATEGORIES: AnnotationCategory[] = [
  'outdated',
  'incorrect',
  'important',
  'needs_review',
  'additional_context',
  'personal_note',
];

const VISIBILITIES: AnnotationVisibilityMode[] = [
  'inherit',
  'private',
  'custom',
];

const STATUSES: ContentStatus[] = [
  'current',
  'outdated',
  'incorrect',
  'needs_review',
  'unverified',
];

function defaultStatusForCategory(category: AnnotationCategory): ContentStatus {
  if (category === 'outdated') return 'outdated';
  if (category === 'incorrect') return 'incorrect';
  if (category === 'needs_review') return 'needs_review';
  return 'current';
}

export const MessageAnnotationsBlock: React.FC<MessageAnnotationsBlockProps> = ({
  targetKind,
  containerId,
  messageId,
  parentMessageAuthorised,
  annotations,
  aiConnections,
  onSaveAnnotation,
  onDeleteAnnotation,
  compact = false,
}) => {
  const { t } = useI18n();
  const a = t.buddyContext.annotations;
  const p = t.buddyContext.permissions;
  const statuses = t.buddyContext.contentStatuses;

  const messageAnnotations = useMemo(
    () =>
      annotations
        .filter(
          (ann) =>
            ann.targetKind === targetKind &&
            ann.containerId === containerId &&
            ann.messageId === messageId
        )
        .sort((x, y) => x.createdAt - y.createdAt),
    [annotations, targetKind, containerId, messageId]
  );

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [category, setCategory] = useState<AnnotationCategory>('additional_context');
  const [visibilityMode, setVisibilityMode] = useState<AnnotationVisibilityMode>('inherit');
  const [visibilityTouched, setVisibilityTouched] = useState(false);
  const [contentStatus, setContentStatus] = useState<ContentStatus>('current');
  const [customBuddyMap, setCustomBuddyMap] = useState<Record<string, boolean>>({});
  const [content, setContent] = useState('');

  const resetForm = () => {
    setFormOpen(false);
    setEditingId(null);
    setCategory('additional_context');
    setVisibilityMode('inherit');
    setVisibilityTouched(false);
    setContentStatus('current');
    setCustomBuddyMap({});
    setContent('');
  };

  const openNewForm = () => {
    setEditingId(null);
    setCategory('additional_context');
    setVisibilityMode('inherit');
    setVisibilityTouched(false);
    setContentStatus('current');
    setCustomBuddyMap({});
    setContent('');
    setFormOpen(true);
  };

  const openEditForm = (ann: MessageAnnotation) => {
    setEditingId(ann.id);
    setCategory(ann.category);
    setVisibilityMode(ann.visibilityMode);
    setVisibilityTouched(true);
    setContentStatus(ann.contentStatus ?? defaultStatusForCategory(ann.category));
    setCustomBuddyMap(ann.buddyAccess?.buddyPermissions ?? {});
    setContent(ann.content);
    setFormOpen(true);
  };

  const handleCategoryChange = (nextCat: AnnotationCategory) => {
    setCategory(nextCat);
    setContentStatus(defaultStatusForCategory(nextCat));
    if (!editingId && !visibilityTouched) {
      setVisibilityMode(nextCat === 'personal_note' ? 'private' : 'inherit');
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = content.trim();
    if (!trimmed) return;
    const now = Date.now();
    const existing = editingId
      ? messageAnnotations.find((x) => x.id === editingId)
      : undefined;

    const saved: MessageAnnotation = {
      id:
        existing?.id ??
        `ann_${now}_${Math.random().toString(36).slice(2, 7)}`,
      targetKind,
      containerId,
      messageId,
      category,
      content: trimmed,
      contentStatus,
      visibilityMode,
      buddyAccess:
        visibilityMode === 'custom'
          ? {
              allowAllBuddies: false,
              buddyPermissions: { ...customBuddyMap },
            }
          : undefined,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };

    onSaveAnnotation(saved);
    resetForm();
  };

  const buddyOptions = useMemo(
    () => [
      { id: DEFAULT_BUDDY_ID, label: p.defaultBuddyOption },
      ...aiConnections.map((c) => ({ id: c.id, label: c.displayName })),
    ],
    [aiConnections, p.defaultBuddyOption]
  );

  return (
    <div
      className={`${
        compact ? 'mt-1.5 pt-1.5' : 'mt-2.5 pt-2.5'
      } border-t border-[#1E1F1C]/8 dark:border-white/10 space-y-2 min-w-0 w-full`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <span className="text-[#6E6C66] dark:text-[#9D9A93] font-medium font-tabular">
          {a.heading}
          {messageAnnotations.length > 0 ? ` (${messageAnnotations.length})` : ''}
        </span>
        {!formOpen && (
          <button
            type="button"
            onClick={openNewForm}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium text-[#2F5E4E] dark:text-[#78C4A8] hover:bg-[#EBF2EF] dark:hover:bg-[#22352E] cursor-pointer"
          >
            <MessageSquarePlus className="w-3 h-3 shrink-0" />
            <span>{a.addNote}</span>
          </button>
        )}
      </div>

      {messageAnnotations.length > 0 && (
        <div className="divide-y divide-[#1E1F1C]/8 dark:divide-white/8">
          {messageAnnotations.map((ann) => {
            const effStatus = ann.contentStatus ?? defaultStatusForCategory(ann.category);
            const isWarningStatus =
              effStatus === 'outdated' || effStatus === 'incorrect';
            return (
              <div key={ann.id} className="py-1.5 space-y-1 min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 min-w-0">
                    <span
                      className={`font-semibold ${
                        isWarningStatus
                          ? 'text-amber-800 dark:text-amber-300'
                          : 'text-[#2F5E4E] dark:text-[#78C4A8]'
                      }`}
                    >
                      {a.categories[ann.category]}
                    </span>
                    <span aria-hidden="true" className="text-[#8A8780]">
                      ·
                    </span>
                    <span className="text-[#5D5B55] dark:text-[#A8A49B]">
                      {statuses[effStatus]}
                    </span>
                    <span aria-hidden="true" className="text-[#8A8780]">
                      ·
                    </span>
                    <span className="inline-flex items-center gap-1 text-[#6E6C66] dark:text-[#9D9A93]">
                      {ann.visibilityMode === 'private' ? (
                        <EyeOff className="w-3 h-3 shrink-0" />
                      ) : (
                        <Shield className="w-3 h-3 shrink-0" />
                      )}
                      <span>{a.visibilities[ann.visibilityMode]}</span>
                    </span>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditForm(ann)}
                      title={a.editNote}
                      aria-label={a.editNote}
                      className="p-1 text-[#6E6C66] dark:text-[#9D9A93] hover:text-[#1E1F1C] dark:hover:text-white cursor-pointer"
                    >
                      <Pencil className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteAnnotation(ann.id)}
                      title={a.deleteNote}
                      aria-label={a.deleteNote}
                      className="p-1 text-[#6E6C66] dark:text-[#9D9A93] hover:text-red-700 dark:hover:text-red-400 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>

                <p className="text-xs leading-relaxed text-[#2D2E2A] dark:text-[#ECEAE4] whitespace-pre-wrap wrap-anywhere">
                  {ann.content}
                </p>

                {ann.visibilityMode === 'private' && (
                  <p className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93] wrap-anywhere">
                    {a.privateHiddenBadge}
                  </p>
                )}

                {ann.visibilityMode !== 'private' && !parentMessageAuthorised && (
                  <p className="text-[11px] text-[#8C6D3F] dark:text-[#D9B675] wrap-anywhere">
                    {a.parentBlockedHint}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}

      {formOpen && (
        <form
          onSubmit={handleSave}
          className="pt-2 border-t border-[#1E1F1C]/10 dark:border-white/10 space-y-2 text-xs min-w-0"
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <label className="space-y-1 min-w-0">
              <span className="block text-[11px] text-[#6E6C66] dark:text-[#9D9A93]">
                {a.categoryLabel}
              </span>
              <select
                value={category}
                onChange={(e) =>
                  handleCategoryChange(e.target.value as AnnotationCategory)
                }
                aria-label={a.categoryLabel}
                className="w-full px-2 py-1.5 text-xs rounded bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4]"
              >
                {CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {a.categories[cat]}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1 min-w-0">
              <span className="block text-[11px] text-[#6E6C66] dark:text-[#9D9A93]">
                {a.visibilityLabel}
              </span>
              <select
                value={visibilityMode}
                onChange={(e) => {
                  setVisibilityTouched(true);
                  setVisibilityMode(e.target.value as AnnotationVisibilityMode);
                }}
                aria-label={a.visibilityLabel}
                className="w-full px-2 py-1.5 text-xs rounded bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4]"
              >
                {VISIBILITIES.map((vis) => (
                  <option key={vis} value={vis}>
                    {a.visibilities[vis]}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1 min-w-0">
              <span className="block text-[11px] text-[#6E6C66] dark:text-[#9D9A93]">
                {t.buddyContext.contentStatusLabel}
              </span>
              <select
                value={contentStatus}
                onChange={(e) => setContentStatus(e.target.value as ContentStatus)}
                aria-label={t.buddyContext.contentStatusLabel}
                className="w-full px-2 py-1.5 text-xs rounded bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4]"
              >
                {STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {statuses[st]}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {visibilityMode === 'custom' && (
            <div className="space-y-1.5 pt-1">
              <div className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93]">
                {a.customBuddiesHint}
              </div>
              <div className="flex flex-wrap gap-2">
                {buddyOptions.map((b) => (
                  <label
                    key={b.id}
                    className="inline-flex items-center gap-1.5 px-2 py-1 rounded bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/15 text-[11px] text-[#1E1F1C] dark:text-[#ECEAE4] cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(customBuddyMap[b.id])}
                      onChange={(e) =>
                        setCustomBuddyMap((prev) => ({
                          ...prev,
                          [b.id]: e.target.checked,
                        }))
                      }
                      className="accent-[#2F5E4E]"
                    />
                    <span className="wrap-anywhere">{b.label}</span>
                  </label>
                ))}
              </div>
            </div>
          )}

          <textarea
            rows={2}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder={a.placeholder}
            className="w-full rounded bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/15 px-2.5 py-1.5 text-xs leading-relaxed text-[#1E1F1C] dark:text-[#ECEAE4] focus:outline-none focus:border-[#2F5E4E]"
          />

          <div className="flex flex-wrap items-center justify-end gap-1.5">
            <button
              type="button"
              onClick={resetForm}
              className="px-2.5 py-1 rounded bg-[#EFECE5] dark:bg-[#2A2C29] text-xs text-[#4F4D47] dark:text-[#C2BEB5] cursor-pointer"
            >
              {a.cancel}
            </button>
            <button
              type="submit"
              disabled={!content.trim()}
              className="px-3 py-1 rounded bg-[#2F5E4E] text-white text-xs font-medium hover:bg-[#264D40] disabled:opacity-40 cursor-pointer"
            >
              {a.saveNote}
            </button>
          </div>
        </form>
      )}
    </div>
  );
};
