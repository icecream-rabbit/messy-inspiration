import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Download,
  ExternalLink,
  FileText,
  FolderInput,
  Link2,
  MoreVertical,
  Palette,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Redo2,
  Shield,
  ShieldOff,
  Tag,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext';
import { useTouchGestures } from '../../hooks/useTouchGestures';
import {
  CanvasItem,
  ContentStatus,
  MessySpaceDoc,
  NoteTone,
  WorkspaceMode,
} from '../../types/models';
import {
  DEFAULT_BUDDY_ID,
  isResourceAuthorisedForBuddy,
} from '../../services/buddyContextService';
import { formatFileSize, normalizeUrl } from '../../utils/formatters';
import { TONE_EDITOR_BG_CLASSES, TONE_SWATCHES } from './toneStyles';

export interface MobileNoteEditorProps {
  item: CanvasItem;
  spaces: MessySpaceDoc[];
  workspaceMode: WorkspaceMode;
  initialEditing: boolean;
  canUndo: boolean;
  canRedo: boolean;
  undoRedoNotice: string | null;
  onUndo: () => void;
  onRedo: () => void;
  onBreakCoalesce: () => void;
  onUpdate: (
    updated: CanvasItem,
    options?: { recordHistory?: boolean; coalesceKey?: string; label?: string }
  ) => void;
  onDelete: (id: string) => void;
  onMoveToSpace: (itemId: string, targetSpaceId: string) => void;
  onClose: () => void;
}

export const MobileNoteEditor: React.FC<MobileNoteEditorProps> = ({
  item,
  spaces,
  workspaceMode,
  initialEditing,
  canUndo,
  canRedo,
  undoRedoNotice,
  onUndo,
  onRedo,
  onBreakCoalesce,
  onUpdate,
  onDelete,
  onMoveToSpace,
  onClose,
}) => {
  const { language, t } = useI18n();
  const s = t.space;

  const [isEditing, setIsEditing] = useState(initialEditing);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [tagDraft, setTagDraft] = useState('');
  const [imageLoadError, setImageLoadError] = useState(false);
  const [viewportStyle, setViewportStyle] = useState<React.CSSProperties>({});

  const bodyRef = useRef<HTMLTextAreaElement>(null);

  // Keyboard-safe viewport sizing using visualViewport API
  useEffect(() => {
    const updateViewport = () => {
      const vv = window.visualViewport;
      if (!vv) {
        setViewportStyle({});
        return;
      }
      setViewportStyle({
        height: `${Math.round(vv.height)}px`,
        top: `${Math.round(vv.offsetTop)}px`,
      });
    };
    updateViewport();
    const vv = window.visualViewport;
    if (vv) {
      vv.addEventListener('resize', updateViewport);
      vv.addEventListener('scroll', updateViewport);
    }
    window.addEventListener('orientationchange', updateViewport);
    return () => {
      if (vv) {
        vv.removeEventListener('resize', updateViewport);
        vv.removeEventListener('scroll', updateViewport);
      }
      window.removeEventListener('orientationchange', updateViewport);
    };
  }, []);

  // Auto-focus body when entering edit mode directly
  useEffect(() => {
    if (isEditing && (item.type === 'note' || item.type === 'long_note')) {
      const id = window.setTimeout(() => {
        bodyRef.current?.focus();
      }, 60);
      return () => window.clearTimeout(id);
    }
  }, [isEditing, item.type]);

  const objectUrl = useMemo(() => {
    if (!item.blob) return null;
    return URL.createObjectURL(item.blob);
  }, [item.blob]);

  useEffect(() => {
    return () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [objectUrl]);

  // Double-tap on reader view enters editing mode smoothly
  const { touchHandlers: readerTouchHandlers } = useTouchGestures({
    targetId: `reader_${item.id}`,
    disabled: isEditing,
    onDoubleTap: () => setIsEditing(true),
  });

  const supportsTone =
    item.type === 'note' || item.type === 'long_note' || item.type === 'url';
  const tags = item.tags ?? [];
  const otherSpaces = spaces.filter((sp) => sp.id !== item.spaceId);

  const handleFieldChange = (
    patch: Partial<CanvasItem>,
    coalesceSuffix: string,
    label: string
  ) => {
    onUpdate(
      {
        ...item,
        ...patch,
        updatedAt: Date.now(),
        origin: 'user',
      },
      {
        recordHistory: true,
        coalesceKey: `mobile_edit:${item.id}:${coalesceSuffix}`,
        label,
      }
    );
  };

  const handleAddTag = () => {
    const cleaned = tagDraft.trim().replace(/^#/, '');
    if (!cleaned) return;
    if (tags.includes(cleaned)) {
      setTagDraft('');
      return;
    }
    onUpdate(
      {
        ...item,
        tags: [...tags, cleaned],
        updatedAt: Date.now(),
      },
      { recordHistory: true, label: 'add_tag' }
    );
    setTagDraft('');
  };

  const handleRemoveTag = (tagToRemove: string) => {
    onUpdate(
      {
        ...item,
        tags: tags.filter((tg) => tg !== tagToRemove),
        updatedAt: Date.now(),
      },
      { recordHistory: true, label: 'remove_tag' }
    );
  };

  const handleClose = () => {
    onBreakCoalesce();
    onClose();
  };

  const isBuddyAllowed = isResourceAuthorisedForBuddy(
    item.buddyAccess,
    DEFAULT_BUDDY_ID
  );
  const currentStatus: ContentStatus = item.contentStatus ?? 'current';

  return (
    <div
      style={viewportStyle}
      className={`fixed inset-x-0 top-0 z-50 h-[100dvh] flex flex-col transition-colors ${
        TONE_EDITOR_BG_CLASSES[item.tone] ?? TONE_EDITOR_BG_CLASSES.paper
      }`}
      role="dialog"
      aria-modal="true"
      aria-label={item.title || s.cardTypes[item.type]}
    >
      {/* Minimal Top Bar (>=44px touch targets) */}
      <header className="shrink-0 flex items-center justify-between gap-1 px-2 py-1.5 border-b border-[#1E1F1C]/10 dark:border-white/12">
        <button
          type="button"
          onClick={handleClose}
          aria-label={s.closeEditor}
          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#1E1F1C] dark:text-[#ECEAE4] active:bg-[#1E1F1C]/10 dark:active:bg-white/15 cursor-pointer"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-0.5">
          <button
            type="button"
            disabled={!canUndo}
            onClick={() => {
              onBreakCoalesce();
              onUndo();
            }}
            aria-label={s.undo}
            title={s.undo}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#1E1F1C] dark:text-[#ECEAE4] disabled:opacity-30 active:bg-[#1E1F1C]/10 dark:active:bg-white/15 cursor-pointer disabled:cursor-default"
          >
            <Undo2 className="w-5 h-5" />
          </button>

          <button
            type="button"
            disabled={!canRedo}
            onClick={() => {
              onBreakCoalesce();
              onRedo();
            }}
            aria-label={s.redo}
            title={s.redo}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#1E1F1C] dark:text-[#ECEAE4] disabled:opacity-30 active:bg-[#1E1F1C]/10 dark:active:bg-white/15 cursor-pointer disabled:cursor-default"
          >
            <Redo2 className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() =>
              onUpdate(
                { ...item, isPinned: !item.isPinned, updatedAt: Date.now() },
                { recordHistory: true, label: 'toggle_pin' }
              )
            }
            aria-label={item.isPinned ? s.unpin : s.pin}
            title={item.isPinned ? s.unpin : s.pin}
            className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl active:bg-[#1E1F1C]/10 dark:active:bg-white/15 cursor-pointer ${
              item.isPinned
                ? 'text-[#2F5E4E] dark:text-[#78C4A8]'
                : 'text-[#5C5A54] dark:text-[#B0ACA2]'
            }`}
          >
            {item.isPinned ? <Pin className="w-5 h-5 fill-current" /> : <Pin className="w-5 h-5" />}
          </button>

          {isEditing ? (
            <button
              type="button"
              onClick={() => {
                onBreakCoalesce();
                setIsEditing(false);
              }}
              className="min-h-[44px] px-3.5 flex items-center gap-1.5 rounded-xl text-sm font-semibold text-[#2F5E4E] dark:text-[#78C4A8] active:bg-[#2F5E4E]/15 cursor-pointer"
            >
              <Check className="w-4 h-4" />
              <span>{s.closeEditor}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setIsEditing(true)}
              className="min-h-[44px] px-3.5 flex items-center gap-1.5 rounded-xl text-sm font-semibold text-[#2F5E4E] dark:text-[#78C4A8] active:bg-[#2F5E4E]/15 cursor-pointer"
            >
              <Pencil className="w-4 h-4" />
              <span>{s.editNote}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setOptionsOpen(true)}
            aria-label={s.moreActions}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#1E1F1C] dark:text-[#ECEAE4] active:bg-[#1E1F1C]/10 dark:active:bg-white/15 cursor-pointer"
          >
            <MoreVertical className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Main Scrollable Content Area */}
      <div
        className="flex-1 min-h-0 overflow-y-auto px-4 py-4 flex flex-col gap-3"
        {...readerTouchHandlers}
      >
        {/* Subtle type + autosave metadata row (zero-pill unboxed) */}
        <div className="flex items-center justify-between text-[11px] text-[#6E6B64] dark:text-[#A8A49B]">
          <span>
            {s.cardTypes[item.type]}
            {!isEditing && ` · ${s.tapToEditHint}`}
          </span>
          <span className="font-tabular">{undoRedoNotice || s.autoSaved}</span>
        </div>

        {/* Title */}
        {isEditing ? (
          <input
            type="text"
            value={item.title}
            onChange={(e) => handleFieldChange({ title: e.target.value }, 'title', 'edit_title')}
            onBlur={onBreakCoalesce}
            placeholder={s.titlePlaceholder}
            aria-label={s.titleAria}
            className="w-full text-[20px] font-semibold leading-snug text-[#1E1F1C] dark:text-[#F0EEE8] bg-transparent border-0 focus:outline-none placeholder:text-[#8E8A80] dark:placeholder:text-[#6E6B64]"
          />
        ) : (
          item.title && (
            <h1 className="text-[20px] font-semibold leading-snug text-[#1E1F1C] dark:text-[#F0EEE8] select-text">
              {item.title}
            </h1>
          )
        )}

        {/* Image Preview */}
        {item.type === 'image' && (
          <div className="rounded-2xl overflow-hidden bg-[#ECEAE3] dark:bg-[#1A1C19] border border-[#1E1F1C]/10 dark:border-white/12 flex items-center justify-center max-h-[52dvh]">
            {objectUrl && !imageLoadError ? (
              <img
                src={objectUrl}
                alt={item.title || item.fileName || s.cardTypes.image}
                onError={() => setImageLoadError(true)}
                className="w-full max-h-[52dvh] object-contain"
              />
            ) : (
              <div className="p-8 text-center text-sm text-[#5C5A54] dark:text-[#B0ACA2]">
                {s.imageFallback}
              </div>
            )}
          </div>
        )}

        {/* Document Card */}
        {item.type === 'document' && (
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-3 px-3.5 py-3 rounded-xl bg-white/80 dark:bg-[#1F211E] border border-[#1E1F1C]/12 dark:border-white/14">
              <div className="flex items-center gap-3 min-w-0">
                <FileText className="w-5 h-5 text-[#2F5E4E] dark:text-[#78C4A8] shrink-0" />
                <div className="min-w-0">
                  <div className="text-sm font-medium text-[#1E1F1C] dark:text-[#F0EEE8] truncate">
                    {item.fileName || item.title}
                  </div>
                  <div className="text-xs text-[#5C5A54] dark:text-[#B0ACA2] font-tabular">
                    {formatFileSize(item.fileSize, language)}
                  </div>
                </div>
              </div>
              {objectUrl && (
                <a
                  href={objectUrl}
                  download={item.fileName || 'document'}
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#2F5E4E] dark:text-[#78C4A8] active:bg-[#2F5E4E]/15 shrink-0"
                  aria-label={s.downloadDoc}
                >
                  <Download className="w-5 h-5" />
                </a>
              )}
            </div>
            {item.textPreview && (
              <div className="text-xs leading-relaxed text-[#3A3834] dark:text-[#D7D4CC] whitespace-pre-wrap bg-white/70 dark:bg-[#1A1C19] rounded-xl p-3 border border-[#1E1F1C]/10 dark:border-white/12">
                {item.textPreview}
              </div>
            )}
          </div>
        )}

        {/* URL Section */}
        {item.type === 'url' && (
          <div className="flex flex-col gap-2">
            {isEditing ? (
              <label className="flex flex-col gap-1">
                <span className="text-xs font-medium text-[#5C5A54] dark:text-[#B0ACA2]">
                  {s.urlInputLabel}
                </span>
                <input
                  type="url"
                  value={item.url ?? ''}
                  onChange={(e) => handleFieldChange({ url: e.target.value }, 'url', 'edit_url')}
                  onBlur={() => {
                    onBreakCoalesce();
                    if (item.url) {
                      const norm = normalizeUrl(item.url);
                      if (norm && norm !== item.url) {
                        onUpdate({ ...item, url: norm, updatedAt: Date.now() }, { recordHistory: false });
                      }
                    }
                  }}
                  placeholder="https://..."
                  aria-label={s.urlAria}
                  className="w-full min-h-[44px] px-3 py-2 text-sm text-[#2F5E4E] dark:text-[#78C4A8] bg-white/80 dark:bg-[#171816] border border-[#1E1F1C]/15 dark:border-white/15 rounded-xl focus:outline-none focus:border-[#2F5E4E]"
                />
              </label>
            ) : (
              item.url && (
                <a
                  href={normalizeUrl(item.url)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[48px] flex items-center justify-between gap-2 px-3.5 py-3 rounded-xl bg-white/85 dark:bg-[#1F211E] border border-[#1E1F1C]/14 dark:border-white/16 text-sm text-[#265243] dark:text-[#7ECBB0] font-medium"
                >
                  <span className="flex items-center gap-2 min-w-0 truncate">
                    <Link2 className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.url}</span>
                  </span>
                  <ExternalLink className="w-4 h-4 shrink-0" />
                </a>
              )
            )}
          </div>
        )}

        {/* Body Content (editable for all note types & captions) */}
        {isEditing ? (
          <textarea
            ref={bodyRef}
            value={item.content}
            onChange={(e) => handleFieldChange({ content: e.target.value }, 'content', 'edit_content')}
            onBlur={onBreakCoalesce}
            placeholder={s.contentPlaceholder}
            aria-label={s.contentAria}
            className="flex-1 min-h-[220px] w-full resize-none text-[16px] leading-relaxed text-[#262723] dark:text-[#E8E5DE] bg-transparent border-0 focus:outline-none placeholder:text-[#8E8A80] dark:placeholder:text-[#6E6B64]"
          />
        ) : (
          <div className="text-[16px] leading-relaxed text-[#262723] dark:text-[#E8E5DE] whitespace-pre-wrap select-text pb-6">
            {item.content || (
              <span className="text-[#78746C] dark:text-[#96928A] italic">
                {s.emptyNoteHint}
              </span>
            )}
          </div>
        )}

        {/* Tags Inline Strip */}
        {tags.length > 0 && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 pt-2 border-t border-[#1E1F1C]/8 dark:border-white/10">
            {tags.map((tag) => (
              <span
                key={tag}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#2F5E4E] dark:text-[#78C4A8]"
              >
                <span>#{tag}</span>
                {isEditing && (
                  <button
                    type="button"
                    onClick={() => handleRemoveTag(tag)}
                    aria-label={s.removeTagAria(tag)}
                    className="p-0.5 text-[#6E6B64] dark:text-[#9D9A93] hover:text-red-700 dark:hover:text-red-400 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Bottom Sheet: More Options (Tone, Tags, Move Space, Buddy Access [AI only], Delete) */}
      {optionsOpen && (
        <div
          className="fixed inset-0 z-[60] bg-black/45 flex flex-col justify-end"
          onClick={() => setOptionsOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-h-[82dvh] overflow-y-auto rounded-t-3xl bg-[#FAF9F5] dark:bg-[#1E201D] border-t border-[#1E1F1C]/10 dark:border-white/12 px-5 pt-2.5 pb-6 space-y-5"
          >
            {/* Drag Handle */}
            <div className="mx-auto w-10 h-1 rounded-full bg-[#1E1F1C]/20 dark:bg-white/25" />

            {/* Note Color Swatches */}
            {supportsTone && (
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#5C5A54] dark:text-[#B0ACA2]">
                  <Palette className="w-4 h-4" />
                  <span>{s.toneLabel}</span>
                </div>
                <div className="flex items-center gap-3">
                  {TONE_SWATCHES.map((dot) => {
                    const label = s.tones[dot.tone];
                    const active = item.tone === dot.tone;
                    return (
                      <button
                        key={dot.tone}
                        type="button"
                        aria-label={s.toneButtonTitle(label)}
                        onClick={() =>
                          onUpdate(
                            { ...item, tone: dot.tone, updatedAt: Date.now() },
                            { recordHistory: true, label: 'change_tone' }
                          )
                        }
                        className={`w-10 h-10 rounded-full border cursor-pointer transition-transform ${dot.swatchClass} ${
                          active
                            ? 'ring-2 ring-[#2F5E4E] dark:ring-[#78C4A8] ring-offset-2 ring-offset-[#FAF9F5] dark:ring-offset-[#1E201D] scale-105'
                            : ''
                        }`}
                      />
                    );
                  })}
                </div>
              </div>
            )}

            {/* Tags Manager */}
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#5C5A54] dark:text-[#B0ACA2]">
                <Tag className="w-4 h-4" />
                <span>{s.tagsLabel}</span>
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleAddTag();
                }}
                className="flex items-center gap-2"
              >
                <input
                  type="text"
                  value={tagDraft}
                  onChange={(e) => setTagDraft(e.target.value)}
                  placeholder={s.addTagPlaceholder}
                  className="flex-1 min-h-[44px] px-3 py-2 text-sm rounded-xl bg-white dark:bg-[#161715] border border-[#1E1F1C]/15 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4] focus:outline-none focus:border-[#2F5E4E]"
                />
                <button
                  type="submit"
                  className="min-h-[44px] px-4 rounded-xl bg-[#2F5E4E] text-white text-sm font-medium flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>{s.addTagBtn}</span>
                </button>
              </form>
              {tags.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {tags.map((tg) => (
                    <button
                      key={tg}
                      type="button"
                      onClick={() => handleRemoveTag(tg)}
                      className="min-h-[36px] inline-flex items-center gap-1.5 px-3 rounded-lg bg-[#EBF2EF] dark:bg-[#22352E] text-xs font-medium text-[#2F5E4E] dark:text-[#78C4A8] cursor-pointer"
                    >
                      <span>#{tg}</span>
                      <X className="w-3.5 h-3.5" />
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Move to another space */}
            {otherSpaces.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#5C5A54] dark:text-[#B0ACA2]">
                  <FolderInput className="w-4 h-4" />
                  <span>{s.moveToSpace}</span>
                </div>
                <div className="flex flex-col divide-y divide-[#1E1F1C]/8 dark:divide-white/10 rounded-xl bg-white dark:bg-[#252723] border border-[#1E1F1C]/10 dark:border-white/12 overflow-hidden">
                  {otherSpaces.map((sp) => (
                    <button
                      key={sp.id}
                      type="button"
                      onClick={() => {
                        onMoveToSpace(item.id, sp.id);
                        setOptionsOpen(false);
                        onClose();
                      }}
                      className="min-h-[46px] px-4 text-left text-sm text-[#1E1F1C] dark:text-[#ECEAE4] active:bg-[#EFECE5] dark:active:bg-white/10 cursor-pointer"
                    >
                      {sp.title || s.spaceUntitledFallback}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Buddy Read Opt-in & Content Status (AI Version ONLY) */}
            {workspaceMode === 'ai' && (
              <div className="space-y-2 pt-2 border-t border-[#1E1F1C]/10 dark:border-white/12">
                <button
                  type="button"
                  onClick={() =>
                    onUpdate(
                      {
                        ...item,
                        buddyAccess: {
                          allowAllBuddies: !isBuddyAllowed,
                          buddyPermissions: {},
                        },
                        updatedAt: Date.now(),
                      },
                      { recordHistory: true, label: 'toggle_buddy_access' }
                    )
                  }
                  className="w-full min-h-[46px] px-4 rounded-xl flex items-center justify-between text-sm bg-white dark:bg-[#252723] border border-[#1E1F1C]/10 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4] cursor-pointer"
                >
                  <span className="flex items-center gap-2.5">
                    {isBuddyAllowed ? (
                      <Shield className="w-4 h-4 text-[#2F5E4E] dark:text-[#78C4A8]" />
                    ) : (
                      <ShieldOff className="w-4 h-4 text-[#6E6C66] dark:text-[#9D9A93]" />
                    )}
                    <span>
                      {isBuddyAllowed
                        ? t.buddyContext.permissions.buddyReadOn
                        : t.buddyContext.permissions.buddyReadOff}
                    </span>
                  </span>
                </button>

                <select
                  value={currentStatus}
                  onChange={(e) =>
                    onUpdate(
                      {
                        ...item,
                        contentStatus: e.target.value as ContentStatus,
                        contentStatusUpdatedAt: Date.now(),
                        updatedAt: Date.now(),
                      },
                      { recordHistory: true, label: 'change_status' }
                    )
                  }
                  aria-label={t.buddyContext.contentStatusLabel}
                  className="w-full min-h-[46px] px-3.5 text-sm rounded-xl bg-white dark:bg-[#252723] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4]"
                >
                  {(
                    ['current', 'outdated', 'incorrect', 'needs_review', 'unverified'] as ContentStatus[]
                  ).map((st) => (
                    <option key={st} value={st}>
                      {t.buddyContext.contentStatuses[st]}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Quick Action Rows */}
            <div className="pt-2 border-t border-[#1E1F1C]/10 dark:border-white/12 space-y-1">
              <button
                type="button"
                onClick={() => {
                  onUpdate(
                    { ...item, isPinned: !item.isPinned, updatedAt: Date.now() },
                    { recordHistory: true, label: 'toggle_pin' }
                  );
                  setOptionsOpen(false);
                }}
                className="w-full min-h-[48px] px-3 flex items-center gap-3 rounded-xl text-sm font-medium text-[#1E1F1C] dark:text-[#ECEAE4] active:bg-[#EFECE5] dark:active:bg-white/10 cursor-pointer"
              >
                {item.isPinned ? <PinOff className="w-4 h-4" /> : <Pin className="w-4 h-4" />}
                <span>{item.isPinned ? s.unpin : s.pin}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setOptionsOpen(false);
                  onDelete(item.id);
                  onClose();
                }}
                className="w-full min-h-[48px] px-3 flex items-center gap-3 rounded-xl text-sm font-medium text-red-700 dark:text-red-400 active:bg-red-500/12 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                <span>{s.deleteItem}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
