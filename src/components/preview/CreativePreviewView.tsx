import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  FileText,
  GitBranch,
  HelpCircle,
  Image as ImageIcon,
  Layers,
  LayoutGrid,
  LayoutTemplate,
  Link2,
  List,
  Pencil,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
  Unlink,
  Upload,
  X,
} from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext';
import {
  AiConnectionProfile,
  AiFeatureRouting,
  AiSummaryRecord,
  ArchiveRecord,
  CanvasItem,
  ChatThread,
  ContentRelationKind,
  CreativeCanvasDoc,
  CreativeFragment,
  CreativePreviewData,
  MessageAnnotation,
  MessySpaceDoc,
  PersonalTemplateDoc,
  PreviewCanonKind,
  PreviewCustomSection,
  PreviewMediaDisplayMode,
  PreviewTemplateKind,
  PreviewTextItem,
  WorkspaceMode,
} from '../../types/models';
import {
  PREVIEW_TEMPLATES,
  createPreviewFromTemplate,
} from '../../services/previewTemplates';
import {
  createPreviewPersonalTemplate,
  instantiatePreviewFromPersonalTemplate,
  parsePersonalTemplateImport,
  triggerDownloadPersonalTemplate,
} from '../../services/personalTemplates';
import { serializeCreativePreviewSnapshot } from '../../utils/textDiff';
import { formatRelativeOrDate } from '../../utils/formatters';
import { CreativeAiSummaryMode } from './CreativeAiSummaryMode';
import { AutoWrapBodyField } from './AutoWrapBodyField';

interface CreativePreviewViewProps {
  workspaceMode: WorkspaceMode;
  previews: CreativePreviewData[];
  activePreviewId: string;
  canvasItems: CanvasItem[];
  creativeCanvases?: CreativeCanvasDoc[];
  messySpaces?: MessySpaceDoc[];
  chatThreads: ChatThread[];
  archiveRecords: ArchiveRecord[];
  messageAnnotations?: MessageAnnotation[];
  aiConnections: AiConnectionProfile[];
  aiFeatureRouting: AiFeatureRouting[];
  aiSummaries: AiSummaryRecord[];
  personalTemplates?: PersonalTemplateDoc[];
  mediaDisplayMode?: PreviewMediaDisplayMode;
  onChangeMediaDisplayMode?: (mode: PreviewMediaDisplayMode) => void;
  onSelectPreview: (id: string) => void;
  onCreatePreview: (created: CreativePreviewData) => void;
  onUpdatePreview: (updated: CreativePreviewData) => void;
  onDeletePreview: (id: string) => void;
  onPropagateSharedItem?: (
    sharedGroupId: string,
    payload: {
      kind: 'fragment' | 'established' | 'undecided' | 'open_question';
      sourcePreviewId: string;
      name?: string;
      summary?: string;
      fragmentKind?: CreativeFragment['kind'];
      text?: string;
    }
  ) => void;
  onSavePersonalTemplate?: (tpl: PersonalTemplateDoc) => void;
  onDeletePersonalTemplate?: (id: string) => void;
  onSaveSummary: (summary: AiSummaryRecord) => void;
  onDeleteSummary: (id: string) => void;
  onJumpToCanvasItem: (itemId: string) => void;
  onNavigateToSettings: () => void;
}

const ALL_CANON_KINDS: PreviewCanonKind[] = [
  'main_canon',
  'if_timeline',
  'au',
  'paro',
  'branching_story',
  'collab_oc',
  'standalone',
  'custom',
];

const BRANCH_TARGET_KINDS: PreviewCanonKind[] = [
  'if_timeline',
  'au',
  'paro',
  'branching_story',
];

function triggerDownloadTextFile(
  fileName: string,
  content: string,
  mimeType: string
) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Multi-line auto-growing title input so long titles never get clipped
 * horizontally on narrow viewports or across English / Traditional Chinese.
 */
const AutoWrapTitleField: React.FC<{
  value: string;
  onChange: (next: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  className: string;
}> = ({ value, onChange, placeholder, ariaLabel, className }) => {
  const ref = useRef<HTMLTextAreaElement>(null);

  const syncHeight = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    const cs = window.getComputedStyle(el);
    const borderY =
      (parseFloat(cs.borderTopWidth) || 0) + (parseFloat(cs.borderBottomWidth) || 0);
    el.style.height = `${Math.ceil(el.scrollHeight + borderY)}px`;
  }, []);

  useEffect(() => {
    syncHeight();
  }, [value, syncHeight]);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => syncHeight());
    observer.observe(el);
    return () => observer.disconnect();
  }, [syncHeight]);

  return (
    <textarea
      ref={ref}
      rows={1}
      value={value}
      onChange={(e) => {
        onChange(e.target.value.replace(/\r?\n/g, ' '));
        syncHeight();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          e.currentTarget.blur();
        }
      }}
      placeholder={placeholder}
      aria-label={ariaLabel}
      className={`resize-none overflow-hidden break-words wrap-anywhere [writing-mode:horizontal-tb] ${className}`}
    />
  );
};

function useCanvasItemObjectUrl(item: CanvasItem | null): string | null {
  const url = useMemo(() => {
    if (!item || !item.blob || item.type !== 'image') return null;
    return URL.createObjectURL(item.blob);
  }, [item]);

  useEffect(() => {
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [url]);

  return url;
}

const RelationControlRow: React.FC<{
  relationKind?: ContentRelationKind;
  sourcePreviewTitle?: string;
  sharedGroupId?: string;
  onChangeRelation: (next: {
    relationKind: ContentRelationKind;
    sharedGroupId?: string;
    clearSource?: boolean;
  }) => void;
}> = ({ relationKind = 'independent', sourcePreviewTitle, sharedGroupId, onChangeRelation }) => {
  const { t } = useI18n();
  const p = t.preview;
  const [editingGroup, setEditingGroup] = useState(false);
  const [draftGroup, setDraftGroup] = useState(sharedGroupId || '');

  useEffect(() => {
    setDraftGroup(sharedGroupId || '');
  }, [sharedGroupId]);

  return (
    <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] pt-1">
      <span
        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded font-medium ${
          relationKind === 'shared'
            ? 'bg-[#EBF2EF] dark:bg-[#22352E] text-[#2F5E4E] dark:text-[#78C4A8]'
            : relationKind === 'inherited'
              ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300'
              : 'bg-[#EFECE5] dark:bg-[#262825] text-[#6E6C66] dark:text-[#9D9A93]'
        }`}
      >
        {relationKind === 'inherited' && sourcePreviewTitle
          ? p.inheritedFromLabel(sourcePreviewTitle)
          : relationKind === 'shared' && sharedGroupId
            ? p.sharedTagLabel(sharedGroupId)
            : p.relations[relationKind]}
      </span>

      {relationKind !== 'independent' && (
        <button
          type="button"
          onClick={() => {
            setEditingGroup(false);
            onChangeRelation({
              relationKind: 'independent',
              clearSource: true,
            });
          }}
          className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border border-[#1E1F1C]/12 dark:border-white/15 bg-white dark:bg-[#232421] text-[#5D5B55] dark:text-[#A8A49B] hover:border-[#2F5E4E] cursor-pointer"
        >
          <Unlink className="w-2.5 h-2.5" />
          <span>{p.detachToIndependentBtn}</span>
        </button>
      )}

      {relationKind !== 'shared' && !editingGroup && (
        <button
          type="button"
          onClick={() => {
            setDraftGroup(sharedGroupId || 'shared_canon');
            setEditingGroup(true);
          }}
          className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border border-[#1E1F1C]/10 dark:border-white/12 text-[#5D5B55] dark:text-[#9D9A93] hover:text-[#2F5E4E] dark:hover:text-[#78C4A8] cursor-pointer"
        >
          <Link2 className="w-2.5 h-2.5" />
          <span>{p.makeSharedBtn}</span>
        </button>
      )}

      {editingGroup && (
        <span className="inline-flex items-center gap-1">
          <input
            type="text"
            value={draftGroup}
            onChange={(e) => setDraftGroup(e.target.value)}
            placeholder={p.linkToSharedPoolPlaceholder}
            className="w-28 px-1.5 py-0.5 rounded bg-white dark:bg-[#232421] border border-[#2F5E4E] text-[10.5px] text-[#1E1F1C] dark:text-[#ECEAE4] focus:outline-none"
          />
          <button
            type="button"
            onClick={() => {
              const cleanPool = draftGroup.trim() || 'shared_canon';
              onChangeRelation({
                relationKind: 'shared',
                sharedGroupId: cleanPool,
              });
              setEditingGroup(false);
            }}
            className="p-0.5 rounded bg-[#2F5E4E] text-white cursor-pointer"
            aria-label={p.makeSharedBtn}
          >
            <Check className="w-2.5 h-2.5" />
          </button>
          <button
            type="button"
            onClick={() => setEditingGroup(false)}
            className="p-0.5 rounded bg-[#EFECE5] dark:bg-[#2A2C29] cursor-pointer"
            aria-label={p.cancelBtn}
          >
            <X className="w-2.5 h-2.5" />
          </button>
        </span>
      )}
    </div>
  );
};

const AlbumImageTile: React.FC<{
  item: CanvasItem;
  onOpenViewer: () => void;
  onUnlink: () => void;
}> = ({ item, onOpenViewer, onUnlink }) => {
  const { t } = useI18n();
  const url = useCanvasItemObjectUrl(item);
  const label = item.title || item.fileName || t.app.unnamedItem;

  return (
    <div className="group relative aspect-[4/3] rounded-lg overflow-hidden bg-[#ECEAE3] dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/12">
      <button
        type="button"
        onClick={onOpenViewer}
        aria-label={label}
        title={label}
        className="w-full h-full block cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2F5E4E]"
      >
        {url ? (
          <img
            src={url}
            alt={label}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center p-3 text-xs text-[#6E6C66] dark:text-[#9D9A93] text-center break-words">
            {label}
          </div>
        )}
      </button>

      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onUnlink();
        }}
        title={t.preview.removeMediaLink}
        aria-label={`${t.preview.removeMediaLink}: ${label}`}
        className="absolute top-1.5 right-1.5 p-1.5 rounded-full bg-black/55 hover:bg-red-700 text-white opacity-90 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 transition-opacity cursor-pointer"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};

const CanvasMediaCard: React.FC<{
  item: CanvasItem;
  onOpenViewer?: () => void;
  onJump: () => void;
  onUnlink: () => void;
}> = ({ item, onOpenViewer, onJump, onUnlink }) => {
  const { t } = useI18n();
  const url = useCanvasItemObjectUrl(item);
  const label = item.title || item.fileName || t.app.unnamedItem;
  const snippet = item.content || item.textPreview || item.url || '';

  return (
    <div className="rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/10 dark:border-white/12 p-3 flex flex-col justify-between gap-2.5 min-w-0">
      {item.type === 'image' && url ? (
        <button
          type="button"
          onClick={onOpenViewer}
          aria-label={label}
          className="h-36 w-full rounded-md overflow-hidden bg-[#ECEAE3] dark:bg-[#232421] border border-[#1E1F1C]/6 dark:border-white/10 cursor-pointer group focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2F5E4E]"
        >
          <img
            src={url}
            alt={label}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
          />
        </button>
      ) : (
        <div className="min-h-[76px] rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/8 dark:border-white/10 p-2.5 text-xs leading-relaxed text-[#4F4D47] dark:text-[#C2BEB5] whitespace-pre-wrap break-words wrap-anywhere lg:max-h-28 lg:overflow-y-auto">
          {snippet || t.preview.noMediaTextPreview}
        </div>
      )}

      <div className="space-y-1.5 min-w-0">
        <div className="flex items-start justify-between gap-2 min-w-0">
          <button
            type="button"
            onClick={onJump}
            className="text-xs font-medium text-[#1E1F1C] dark:text-[#ECEAE4] hover:text-[#2F5E4E] dark:hover:text-[#78C4A8] break-words wrap-anywhere text-left cursor-pointer min-w-0 flex-1 leading-snug"
          >
            {label}
          </button>
          <button
            type="button"
            onClick={onUnlink}
            className="text-[11px] text-[#7A7770] dark:text-[#9D9A93] hover:text-red-700 dark:hover:text-red-400 shrink-0 cursor-pointer"
          >
            {t.preview.removeMediaLink}
          </button>
        </div>
        {item.type === 'image' && snippet && (
          <p className="text-[11px] leading-relaxed text-[#6E6C66] dark:text-[#9D9A93] whitespace-pre-wrap break-words wrap-anywhere lg:line-clamp-2">
            {snippet}
          </p>
        )}
      </div>
    </div>
  );
};

const ImageLightboxModal: React.FC<{
  items: CanvasItem[];
  activeIndex: number;
  onChangeIndex: (nextIndex: number) => void;
  onJump: (itemId: string) => void;
  onUnlink: (itemId: string) => void;
  onClose: () => void;
}> = ({ items, activeIndex, onChangeIndex, onJump, onUnlink, onClose }) => {
  const { t } = useI18n();
  const safeIndex = Math.max(0, Math.min(activeIndex, items.length - 1));
  const currentItem = items[safeIndex] ?? null;
  const imageUrl = useCanvasItemObjectUrl(currentItem);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === 'ArrowLeft' && items.length > 1) {
        onChangeIndex((safeIndex - 1 + items.length) % items.length);
      } else if (e.key === 'ArrowRight' && items.length > 1) {
        onChangeIndex((safeIndex + 1) % items.length);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [items.length, safeIndex, onChangeIndex, onClose]);

  if (!currentItem) return null;
  const label = currentItem.title || currentItem.fileName || t.app.unnamedItem;
  const description = currentItem.content || currentItem.textPreview || '';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={label}
      className="fixed inset-0 z-50 flex flex-col bg-black/85 backdrop-blur-xs text-white"
      onClick={onClose}
    >
      <div
        className="flex items-center justify-between gap-3 px-4 sm:px-6 py-3 border-b border-white/10 shrink-0"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="min-w-0 flex-1">
          <div className="text-sm font-semibold text-white break-words">
            {label}
          </div>
          {items.length > 1 && (
            <div className="text-[11px] text-white/70 font-tabular mt-0.5">
              {t.preview.mediaViewerCount(safeIndex + 1, items.length)}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              onClose();
              onJump(currentItem.id);
            }}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-white/10 hover:bg-white/20 text-xs font-medium text-white cursor-pointer"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{t.preview.mediaViewerJump}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              const targetId = currentItem.id;
              if (items.length <= 1) {
                onClose();
              } else if (safeIndex >= items.length - 1) {
                onChangeIndex(items.length - 2);
              }
              onUnlink(targetId);
            }}
            className="px-2.5 py-1.5 rounded-md bg-white/10 hover:bg-red-700/80 text-xs font-medium text-white cursor-pointer"
          >
            {t.preview.mediaViewerUnlink}
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.preview.mediaViewerClose}
            className="p-2 rounded-md bg-white/10 hover:bg-white/20 text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div
        className="flex-1 min-h-0 relative flex items-center justify-center p-4 sm:p-8"
        onClick={onClose}
      >
        {items.length > 1 && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onChangeIndex((safeIndex - 1 + items.length) % items.length);
            }}
            aria-label={t.preview.mediaViewerPrev}
            className="absolute left-3 sm:left-6 z-10 p-2.5 rounded-full bg-black/55 hover:bg-black/80 border border-white/15 text-white cursor-pointer"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
        )}

        <div
          className="max-w-full max-h-full flex items-center justify-center"
          onClick={(e) => e.stopPropagation()}
        >
          {imageUrl ? (
            <img
              src={imageUrl}
              alt={label}
              referrerPolicy="no-referrer"
              className="max-w-full max-h-[72vh] w-auto h-auto object-contain rounded-lg shadow-2xl"
            />
          ) : (
            <div className="p-8 rounded-lg bg-white/10 text-sm text-white/80">
              {label}
            </div>
          )}
        </div>

        {items.length > 1 && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onChangeIndex((safeIndex + 1) % items.length);
            }}
            aria-label={t.preview.mediaViewerNext}
            className="absolute right-3 sm:right-6 z-10 p-2.5 rounded-full bg-black/55 hover:bg-black/80 border border-white/15 text-white cursor-pointer"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        )}
      </div>

      {description && (
        <div
          className="px-4 sm:px-6 py-3 bg-black/60 border-t border-white/10 text-center shrink-0"
          onClick={(e) => e.stopPropagation()}
        >
          <p className="max-w-3xl mx-auto text-xs sm:text-[13px] leading-relaxed text-white/90 break-words">
            {description}
          </p>
        </div>
      )}
    </div>
  );
};

export const CreativePreviewView: React.FC<CreativePreviewViewProps> = ({
  workspaceMode,
  previews,
  activePreviewId,
  canvasItems,
  creativeCanvases = [],
  messySpaces = [],
  chatThreads,
  archiveRecords,
  messageAnnotations = [],
  aiConnections,
  aiFeatureRouting,
  aiSummaries,
  personalTemplates = [],
  mediaDisplayMode,
  onChangeMediaDisplayMode,
  onSelectPreview,
  onCreatePreview,
  onUpdatePreview,
  onDeletePreview,
  onPropagateSharedItem,
  onSavePersonalTemplate,
  onDeletePersonalTemplate,
  onSaveSummary,
  onDeleteSummary,
  onJumpToCanvasItem,
  onNavigateToSettings,
}) => {
  const { language, t } = useI18n();
  const p = t.preview;

  const preview = useMemo(
    () => previews.find((item) => item.id === activePreviewId) ?? previews[0] ?? null,
    [previews, activePreviewId]
  );

  const [previewMode, setPreviewMode] = useState<'original' | 'ai_summary'>('original');
  const effectiveMode: 'original' | 'ai_summary' =
    workspaceMode === 'anti_ai' ? 'original' : previewMode;

  useEffect(() => {
    if (workspaceMode === 'anti_ai' && previewMode !== 'original') {
      setPreviewMode('original');
    }
  }, [workspaceMode, previewMode]);

  const [localMediaMode, setLocalMediaMode] =
    useState<PreviewMediaDisplayMode>('captions');
  const activeMediaMode = mediaDisplayMode ?? localMediaMode;
  const setMediaMode = (mode: PreviewMediaDisplayMode) => {
    setLocalMediaMode(mode);
    onChangeMediaDisplayMode?.(mode);
  };

  const [showLinkPicker, setShowLinkPicker] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  // Multi-preview management & template panels
  const [templatePanelOpen, setTemplatePanelOpen] = useState(false);
  const [newTitleDraft, setNewTitleDraft] = useState('');
  const [newCanonDraft, setNewCanonDraft] = useState<PreviewCanonKind>('main_canon');
  const [personalTplName, setPersonalTplName] = useState('');
  const [confirmDeleteTplId, setConfirmDeleteTplId] = useState<string | null>(null);
  const [branchMenuOpen, setBranchMenuOpen] = useState(false);
  const [renamingHeader, setRenamingHeader] = useState(false);
  const [renameHeaderValue, setRenameHeaderValue] = useState('');
  const [confirmDeletePreview, setConfirmDeletePreview] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const personalTplImportRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setConfirmDeletePreview(false);
    setBranchMenuOpen(false);
    setRenamingHeader(false);
  }, [preview?.id]);

  const showToast = useCallback((msg: string) => {
    setStatusNotice(msg);
    window.setTimeout(() => setStatusNotice(null), 3200);
  }, []);

  const previewPersonalTemplates = useMemo(
    () => personalTemplates.filter((tpl) => tpl.scope === 'creative_preview'),
    [personalTemplates]
  );

  const spaceNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const sp of messySpaces) {
      map.set(sp.id, sp.title || t.space.spaceUntitledFallback);
    }
    return map;
  }, [messySpaces, t.space.spaceUntitledFallback]);

  const handleCreatePreviewByTemplate = (
    templateId: PreviewTemplateKind,
    canonOverride?: PreviewCanonKind
  ) => {
    const created = createPreviewFromTemplate({
      templateId,
      language,
      titleOverride: newTitleDraft.trim() || undefined,
      canonKindOverride: canonOverride,
    });
    setNewTitleDraft('');
    setTemplatePanelOpen(false);
    onCreatePreview(created);
    onSelectPreview(created.id);
  };

  const handleApplyPersonalTemplate = (tpl: PersonalTemplateDoc) => {
    const created = instantiatePreviewFromPersonalTemplate(
      tpl,
      newTitleDraft.trim() || undefined
    );
    setNewTitleDraft('');
    setTemplatePanelOpen(false);
    onCreatePreview(created);
    onSelectPreview(created.id);
  };

  const handleSaveCurrentAsPersonalTemplate = () => {
    if (!preview || !onSavePersonalTemplate) return;
    const tplTitle =
      personalTplName.trim() || preview.conceptTitle || p.title;
    const tpl = createPreviewPersonalTemplate(tplTitle, preview);
    onSavePersonalTemplate(tpl);
    setPersonalTplName('');
    showToast(p.savedTemplateSuccess(tpl.title));
  };

  const handleDuplicateIndependent = () => {
    if (!preview) return;
    const now = Date.now();
    const copyId = `preview_${now}_${Math.random().toString(36).slice(2, 6)}`;
    const copy: CreativePreviewData = {
      ...preview,
      id: copyId,
      conceptTitle: `${preview.conceptTitle || p.title} (${t.services.copySuffix})`,
      sourcePreviewId: undefined,
      sourcePreviewTitle: undefined,
      fragments: preview.fragments.map((f, idx) => ({
        ...f,
        id: `${copyId}_frag_${idx}_${Math.random().toString(36).slice(2, 5)}`,
        relationKind: 'independent',
        sourcePreviewId: undefined,
        sourcePreviewTitle: undefined,
        sourceItemId: undefined,
        sharedGroupId: undefined,
        origin: 'user',
      })),
      establishedItems: preview.establishedItems.map((it, idx) => ({
        ...it,
        id: `${copyId}_est_${idx}_${Math.random().toString(36).slice(2, 5)}`,
        relationKind: 'independent',
        sourcePreviewId: undefined,
        sourcePreviewTitle: undefined,
        sourceItemId: undefined,
        sharedGroupId: undefined,
        origin: 'user',
      })),
      undecidedItems: preview.undecidedItems.map((it, idx) => ({
        ...it,
        id: `${copyId}_und_${idx}_${Math.random().toString(36).slice(2, 5)}`,
        relationKind: 'independent',
        sourcePreviewId: undefined,
        sourcePreviewTitle: undefined,
        sourceItemId: undefined,
        sharedGroupId: undefined,
        origin: 'user',
      })),
      openQuestions: preview.openQuestions.map((it, idx) => ({
        ...it,
        id: `${copyId}_q_${idx}_${Math.random().toString(36).slice(2, 5)}`,
        relationKind: 'independent',
        sourcePreviewId: undefined,
        sourcePreviewTitle: undefined,
        sourceItemId: undefined,
        sharedGroupId: undefined,
        origin: 'user',
      })),
      customSections: (preview.customSections ?? []).map((sec, idx) => ({
        ...sec,
        id: `${copyId}_sec_${idx}`,
      })),
      linkedCanvasItemIds: [...preview.linkedCanvasItemIds],
      createdAt: now,
      updatedAt: now,
      origin: 'user',
    };
    onCreatePreview(copy);
    onSelectPreview(copy.id);
  };

  const handleBranchAsIfAu = (branchCanon: PreviewCanonKind) => {
    if (!preview) return;
    const now = Date.now();
    const branchId = `preview_${now}_${Math.random().toString(36).slice(2, 6)}`;
    const branchSuffix = p.canonKinds[branchCanon];
    const sourceTitle = preview.conceptTitle || p.title;
    const branchTemplate: PreviewTemplateKind =
      branchCanon === 'if_timeline'
        ? 'if_timeline'
        : branchCanon === 'au' || branchCanon === 'paro'
          ? 'au_paro'
          : branchCanon === 'branching_story'
            ? 'branching_story'
            : preview.templateKind ?? 'custom';

    const branched: CreativePreviewData = {
      ...preview,
      id: branchId,
      conceptTitle: `${sourceTitle} [${branchSuffix}]`,
      templateKind: branchTemplate,
      canonKind: branchCanon,
      sourcePreviewId: preview.id,
      sourcePreviewTitle: sourceTitle,
      fragments: preview.fragments.map((f, idx) => ({
        ...f,
        id: `${branchId}_frag_${idx}_${Math.random().toString(36).slice(2, 5)}`,
        relationKind: 'inherited',
        sourcePreviewId: preview.id,
        sourcePreviewTitle: sourceTitle,
        sourceItemId: f.id,
        sharedGroupId: undefined,
        origin: 'user',
      })),
      establishedItems: preview.establishedItems.map((it, idx) => ({
        ...it,
        id: `${branchId}_est_${idx}_${Math.random().toString(36).slice(2, 5)}`,
        relationKind: 'inherited',
        sourcePreviewId: preview.id,
        sourcePreviewTitle: sourceTitle,
        sourceItemId: it.id,
        sharedGroupId: undefined,
        origin: 'user',
      })),
      undecidedItems: preview.undecidedItems.map((it, idx) => ({
        ...it,
        id: `${branchId}_und_${idx}_${Math.random().toString(36).slice(2, 5)}`,
        relationKind: 'inherited',
        sourcePreviewId: preview.id,
        sourcePreviewTitle: sourceTitle,
        sourceItemId: it.id,
        sharedGroupId: undefined,
        origin: 'user',
      })),
      openQuestions: preview.openQuestions.map((it, idx) => ({
        ...it,
        id: `${branchId}_q_${idx}_${Math.random().toString(36).slice(2, 5)}`,
        relationKind: 'inherited',
        sourcePreviewId: preview.id,
        sourcePreviewTitle: sourceTitle,
        sourceItemId: it.id,
        sharedGroupId: undefined,
        origin: 'user',
      })),
      customSections: (preview.customSections ?? []).map((sec, idx) => ({
        ...sec,
        id: `${branchId}_sec_${idx}`,
      })),
      linkedCanvasItemIds: [...preview.linkedCanvasItemIds],
      createdAt: now,
      updatedAt: now,
      origin: 'user',
    };

    setBranchMenuOpen(false);
    onCreatePreview(branched);
    onSelectPreview(branched.id);
  };

  const commit = (next: Partial<CreativePreviewData>) => {
    if (!preview) return;
    onUpdatePreview({
      ...preview,
      ...next,
      updatedAt: Date.now(),
    });
    setJustSaved(true);
    window.setTimeout(() => setJustSaved(false), 1800);
  };

  const updateListItem = (
    key: 'establishedItems' | 'undecidedItems' | 'openQuestions',
    id: string,
    text: string
  ) => {
    if (!preview) return;
    const targetItem = preview[key].find((item) => item.id === id);
    const nextList = preview[key].map((item) =>
      item.id === id ? { ...item, text, origin: 'user' as const } : item
    );
    commit({ [key]: nextList });

    // Only propagate if explicitly opted into 'shared' with a pool ID
    if (
      targetItem?.relationKind === 'shared' &&
      targetItem.sharedGroupId &&
      onPropagateSharedItem
    ) {
      const payloadKind =
        key === 'establishedItems'
          ? 'established'
          : key === 'undecidedItems'
            ? 'undecided'
            : 'open_question';
      onPropagateSharedItem(targetItem.sharedGroupId, {
        kind: payloadKind,
        sourcePreviewId: preview.id,
        text,
      });
    }
  };

  const updateListItemRelation = (
    key: 'establishedItems' | 'undecidedItems' | 'openQuestions',
    id: string,
    nextRel: {
      relationKind: ContentRelationKind;
      sharedGroupId?: string;
      clearSource?: boolean;
    }
  ) => {
    if (!preview) return;
    const nextList = preview[key].map((item) => {
      if (item.id !== id) return item;
      return {
        ...item,
        relationKind: nextRel.relationKind,
        sharedGroupId:
          nextRel.relationKind === 'shared' ? nextRel.sharedGroupId : undefined,
        sourcePreviewId: nextRel.clearSource ? undefined : item.sourcePreviewId,
        sourcePreviewTitle: nextRel.clearSource
          ? undefined
          : item.sourcePreviewTitle,
        sourceItemId: nextRel.clearSource ? undefined : item.sourceItemId,
      };
    });
    commit({ [key]: nextList });
  };

  const addListItem = (
    key: 'establishedItems' | 'undecidedItems' | 'openQuestions',
    defaultText: string
  ) => {
    if (!preview) return;
    const nextItem: PreviewTextItem = {
      id: `${key}_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      text: defaultText,
      origin: 'user',
      relationKind: 'independent',
    };
    commit({ [key]: [...preview[key], nextItem] });
  };

  const removeListItem = (
    key: 'establishedItems' | 'undecidedItems' | 'openQuestions',
    id: string
  ) => {
    if (!preview) return;
    commit({ [key]: preview[key].filter((item) => item.id !== id) });
  };

  const updateFragment = (id: string, patch: Partial<CreativeFragment>) => {
    if (!preview) return;
    const target = preview.fragments.find((f) => f.id === id);
    const updatedFrag = target ? { ...target, ...patch, origin: 'user' as const } : null;
    commit({
      fragments: preview.fragments.map((f) =>
        f.id === id ? { ...f, ...patch, origin: 'user' as const } : f
      ),
    });

    if (
      updatedFrag &&
      updatedFrag.relationKind === 'shared' &&
      updatedFrag.sharedGroupId &&
      onPropagateSharedItem
    ) {
      onPropagateSharedItem(updatedFrag.sharedGroupId, {
        kind: 'fragment',
        sourcePreviewId: preview.id,
        name: updatedFrag.name,
        summary: updatedFrag.summary,
        fragmentKind: updatedFrag.kind,
      });
    }
  };

  const addFragment = (kind: CreativeFragment['kind']) => {
    if (!preview) return;
    const newFrag: CreativeFragment = {
      id: `frag_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      kind,
      name:
        kind === 'character'
          ? p.fragmentNewCharName
          : p.fragmentNewWorldName,
      summary: '',
      origin: 'user',
      relationKind: 'independent',
    };
    commit({ fragments: [...preview.fragments, newFrag] });
  };

  const removeFragment = (id: string) => {
    if (!preview) return;
    commit({ fragments: preview.fragments.filter((f) => f.id !== id) });
  };

  const addCustomSection = () => {
    if (!preview) return;
    const sec: PreviewCustomSection = {
      id: `sec_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      title: '',
      content: '',
    };
    commit({ customSections: [...(preview.customSections ?? []), sec] });
  };

  const updateCustomSection = (
    id: string,
    patch: Partial<PreviewCustomSection>
  ) => {
    if (!preview) return;
    commit({
      customSections: (preview.customSections ?? []).map((s) =>
        s.id === id ? { ...s, ...patch } : s
      ),
    });
  };

  const removeCustomSection = (id: string) => {
    if (!preview) return;
    commit({
      customSections: (preview.customSections ?? []).filter((s) => s.id !== id),
    });
  };

  const toggleLinkedCanvasItem = (canvasId: string) => {
    if (!preview) return;
    const exists = preview.linkedCanvasItemIds.includes(canvasId);
    const nextIds = exists
      ? preview.linkedCanvasItemIds.filter((id) => id !== canvasId)
      : [...preview.linkedCanvasItemIds, canvasId];
    commit({ linkedCanvasItemIds: nextIds });
  };

  const linkedCanvasItems = useMemo(
    () =>
      preview
        ? canvasItems.filter((item) =>
            preview.linkedCanvasItemIds.includes(item.id)
          )
        : [],
    [canvasItems, preview]
  );

  const linkedImageItems = useMemo(
    () => linkedCanvasItems.filter((item) => item.type === 'image' && item.blob),
    [linkedCanvasItems]
  );

  const linkedNonImageItems = useMemo(
    () => linkedCanvasItems.filter((item) => item.type !== 'image' || !item.blob),
    [linkedCanvasItems]
  );

  const openLightboxForItem = (itemId: string) => {
    const idx = linkedImageItems.findIndex((it) => it.id === itemId);
    if (idx >= 0) {
      setLightboxIndex(idx);
    }
  };

  const hiddenTemplateImportInput = (
    <input
      ref={personalTplImportRef}
      type="file"
      accept=".json,application/json"
      className="hidden"
      onChange={(e) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file) return;
        void parsePersonalTemplateImport(file, ['creative_preview'])
          .then((tpl) => {
            onSavePersonalTemplate?.(tpl);
            showToast(p.importTemplateSuccess(tpl.title));
          })
          .catch(() => {
            showToast(p.importTemplateError);
          });
      }}
    />
  );

  const renderTemplateChooserCard = () => (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center gap-2">
        <input
          type="text"
          value={newTitleDraft}
          onChange={(e) => setNewTitleDraft(e.target.value)}
          placeholder={p.conceptTitlePlaceholder}
          className="flex-1 px-3 py-1.5 text-xs rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4] focus:outline-none focus:border-[#2F5E4E]"
        />
        <select
          value={newCanonDraft}
          onChange={(e) => setNewCanonDraft(e.target.value as PreviewCanonKind)}
          aria-label={p.canonKindLabel}
          className="px-2.5 py-1.5 text-xs rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4]"
        >
          {ALL_CANON_KINDS.map((ck) => (
            <option key={ck} value={ck}>
              {p.canonKinds[ck]}
            </option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-64 overflow-y-auto pr-0.5">
        {PREVIEW_TEMPLATES.map((tpl) => (
          <button
            key={tpl.id}
            type="button"
            onClick={() => handleCreatePreviewByTemplate(tpl.id)}
            className={`text-left p-2.5 rounded-lg border transition-colors cursor-pointer ${
              tpl.id === 'custom'
                ? 'bg-[#EBF2EF]/70 dark:bg-[#22352E]/60 border-[#2F5E4E]/35'
                : 'bg-[#FAF9F5] dark:bg-[#171816] border-[#1E1F1C]/10 dark:border-white/12 hover:border-[#2F5E4E]'
            }`}
          >
            <div className="text-xs font-medium text-[#1E1F1C] dark:text-[#ECEAE4]">
              {p.templates[tpl.id]}
            </div>
            <div className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93] mt-0.5 leading-snug">
              {p.templatesDesc[tpl.id]}
            </div>
          </button>
        ))}
      </div>

      {onSavePersonalTemplate && (
        <div className="pt-3 border-t border-[#1E1F1C]/10 dark:border-white/10 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
              {p.personalTemplatesTitle}
            </span>
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#EBF2EF] dark:bg-[#22352E] text-[#2F5E4E] dark:text-[#78C4A8]">
              {p.personalTemplatesBadge}
            </span>
          </div>

          {preview && (
            <div className="flex flex-wrap items-center gap-1.5">
              <input
                type="text"
                value={personalTplName}
                onChange={(e) => setPersonalTplName(e.target.value)}
                placeholder={p.templateNamePlaceholder}
                className="flex-1 min-w-[160px] px-2.5 py-1.5 text-xs rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4] focus:outline-none focus:border-[#2F5E4E]"
              />
              <button
                type="button"
                onClick={handleSaveCurrentAsPersonalTemplate}
                className="px-3 py-1.5 rounded-lg bg-[#2F5E4E] hover:bg-[#264D40] text-white text-xs font-medium cursor-pointer"
              >
                {p.saveAsTemplateBtn}
              </button>
            </div>
          )}

          {previewPersonalTemplates.length > 0 && (
            <div className="space-y-1.5 max-h-40 overflow-y-auto pr-0.5">
              {previewPersonalTemplates.map((tpl) => (
                <div
                  key={tpl.id}
                  className="flex items-center justify-between gap-2 p-2 rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/10 dark:border-white/12"
                >
                  <button
                    type="button"
                    onClick={() => handleApplyPersonalTemplate(tpl)}
                    className="flex-1 min-w-0 text-left cursor-pointer"
                  >
                    <div className="text-xs font-medium text-[#1E1F1C] dark:text-[#ECEAE4] break-words wrap-anywhere lg:truncate">
                      {tpl.title}
                    </div>
                    <div className="text-[10.5px] text-[#2F5E4E] dark:text-[#78C4A8]">
                      {p.applyTemplateBtn}
                    </div>
                  </button>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => triggerDownloadPersonalTemplate(tpl)}
                      title={p.exportTemplateJson}
                      className="p-1 rounded hover:bg-black/5 dark:hover:bg-white/10 text-[#5D5B55] dark:text-[#A8A49B] cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </button>
                    {confirmDeleteTplId === tpl.id ? (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            onDeletePersonalTemplate?.(tpl.id);
                            setConfirmDeleteTplId(null);
                          }}
                          className="px-1.5 py-0.5 rounded bg-red-700 text-white text-[10px] cursor-pointer"
                        >
                          {p.confirmDeleteBtn}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteTplId(null)}
                          className="px-1.5 py-0.5 rounded bg-[#EFECE5] dark:bg-[#2A2C29] text-[10px] cursor-pointer"
                        >
                          {p.cancelBtn}
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteTplId(tpl.id)}
                        className="p-1 rounded hover:text-red-700 dark:hover:text-red-400 text-[#5D5B55] dark:text-[#A8A49B] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={() => personalTplImportRef.current?.click()}
            className="w-full flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#EFECE5] dark:bg-[#2A2C29] hover:bg-[#E5E1D8] dark:hover:bg-[#333632] text-xs font-medium text-[#1E1F1C] dark:text-[#ECEAE4] cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>{p.importTemplateJson}</span>
          </button>
        </div>
      )}
    </div>
  );

  // Clean 0-Preview Empty State
  if (!preview) {
    return (
      <div className="flex flex-col h-full min-w-0 max-w-full bg-[#F6F5F0] dark:bg-[#161715]">
        {hiddenTemplateImportInput}
        <header className="px-4 sm:px-6 py-3.5 bg-[#FAF9F5] dark:bg-[#1C1D1B] border-b border-[#1E1F1C]/10 dark:border-white/10 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <h2 className="text-lg font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
            {p.title}
          </h2>
          <button
            type="button"
            onClick={() => handleCreatePreviewByTemplate('custom', 'main_canon')}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#2F5E4E] hover:bg-[#264D40] text-white text-xs font-medium cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{p.createFirstPreviewBtn}</span>
          </button>
        </header>

        <div className="flex-1 overflow-y-auto p-4 sm:p-8 flex items-start sm:items-center justify-center">
          <div className="w-full max-w-2xl rounded-2xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/12 shadow-sm p-6 sm:p-8 space-y-5">
            <div className="text-center space-y-1.5">
              <h3 className="text-base font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                {p.noPreviewsTitle}
              </h3>
              <p className="text-xs text-[#6E6C66] dark:text-[#9D9A93] leading-relaxed">
                {p.noPreviewsDesc}
              </p>
            </div>

            {renderTemplateChooserCard()}

            {statusNotice && (
              <p className="text-xs text-center text-[#2F5E4E] dark:text-[#78C4A8]">
                {statusNotice}
              </p>
            )}
          </div>
        </div>
      </div>
    );
  }

  const activeCanonKind: PreviewCanonKind = preview.canonKind ?? 'main_canon';
  const showIsolationBanner =
    activeCanonKind === 'if_timeline' ||
    activeCanonKind === 'au' ||
    activeCanonKind === 'paro' ||
    activeCanonKind === 'branching_story' ||
    Boolean(preview.sourcePreviewTitle);

  return (
    <div className="flex flex-col h-full min-w-0 max-w-full bg-[#F6F5F0] dark:bg-[#161715] @container [writing-mode:horizontal-tb]">
      {hiddenTemplateImportInput}

      <header className="flex flex-col gap-2.5 px-4 sm:px-6 py-3 bg-[#FAF9F5] dark:bg-[#1C1D1B] border-b border-[#1E1F1C]/10 dark:border-white/10 shrink-0 relative z-20">
        <div className="flex flex-col @2xl:flex-row @2xl:items-center @2xl:justify-between gap-2.5">
          <div className="min-w-0 flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] break-words">
              {p.title}
            </h2>

            {/* Multi-Preview Selector */}
            <div className="relative flex items-center">
              <select
                value={preview.id}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === '__new_preview__') {
                    handleCreatePreviewByTemplate('custom', 'main_canon');
                    return;
                  }
                  onSelectPreview(val);
                }}
                aria-label={p.previewSelectAria}
                className="max-w-[190px] sm:max-w-[260px] pl-2.5 pr-6 py-1.5 text-xs font-semibold rounded-lg bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4] appearance-none cursor-pointer truncate"
              >
                {previews.map((pv) => (
                  <option key={pv.id} value={pv.id}>
                    {(pv.conceptTitle || p.title)}
                    {pv.canonKind ? ` · ${p.canonKinds[pv.canonKind]}` : ''}
                  </option>
                ))}
                <option value="__new_preview__">+ {p.newPreview}</option>
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-[#6E6C66] absolute right-2 pointer-events-none" />
            </div>

            {/* Canon / Timeline Category */}
            <select
              value={activeCanonKind}
              onChange={(e) =>
                commit({ canonKind: e.target.value as PreviewCanonKind })
              }
              aria-label={p.canonKindLabel}
              title={p.canonKindLabel}
              className="px-2 py-1.5 text-[11px] font-medium rounded-lg bg-[#EBF2EF] dark:bg-[#22352E] border border-[#2F5E4E]/25 text-[#2F5E4E] dark:text-[#78C4A8] cursor-pointer"
            >
              {ALL_CANON_KINDS.map((ck) => (
                <option key={ck} value={ck}>
                  {p.canonKinds[ck]}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2 max-w-full shrink-0">
            {/* Two Distinct Modes Switcher (AI Mode only) */}
            {workspaceMode === 'ai' && (
              <div
                role="tablist"
                aria-label={p.switcherAria}
                className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#EFECE5] dark:bg-[#171816] border border-[#1E1F1C]/8 dark:border-white/10 max-w-full"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={effectiveMode === 'original'}
                  onClick={() => setPreviewMode('original')}
                  className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    effectiveMode === 'original'
                      ? 'bg-white dark:bg-[#2A2C29] text-[#1E1F1C] dark:text-[#ECEAE4] shadow-xs'
                      : 'text-[#5D5B55] dark:text-[#9D9A93] hover:text-[#1E1F1C] dark:hover:text-white'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>{p.mode1Tab}</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={effectiveMode === 'ai_summary'}
                  onClick={() => setPreviewMode('ai_summary')}
                  className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    effectiveMode === 'ai_summary'
                      ? 'bg-white dark:bg-[#2A2C29] text-[#1E1F1C] dark:text-[#ECEAE4] shadow-xs'
                      : 'text-[#5D5B55] dark:text-[#9D9A93] hover:text-[#1E1F1C] dark:hover:text-white'
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#2F5E4E] dark:text-[#78C4A8]" />
                  <span>{p.mode2Tab}</span>
                </button>
              </div>
            )}

            {effectiveMode === 'original' && (
              <div className="flex items-center gap-2 text-xs text-[#6E6C66] dark:text-[#9D9A93]">
                {justSaved ? (
                  <span className="flex items-center gap-1 text-[#2F5E4E] dark:text-[#78C4A8] font-medium">
                    <Check className="w-3.5 h-3.5" />
                    {p.autoSaved}
                  </span>
                ) : (
                  <span className="font-tabular">
                    {p.lastUpdated(
                      formatRelativeOrDate(preview.updatedAt, language)
                    )}
                  </span>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Project Toolbar: Templates, Rename, Duplicate, Branch IF/AU, Export, Delete */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[#1E1F1C]/6 dark:border-white/8 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => handleCreatePreviewByTemplate('custom', 'main_canon')}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4] hover:border-[#2F5E4E] cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{p.newPreview}</span>
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setTemplatePanelOpen((v) => !v);
                  setBranchMenuOpen(false);
                }}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border cursor-pointer ${
                  templatePanelOpen
                    ? 'bg-[#EBF2EF] dark:bg-[#22352E] border-[#2F5E4E] text-[#2F5E4E] dark:text-[#78C4A8] font-medium'
                    : 'bg-white dark:bg-[#232421] border-[#1E1F1C]/12 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4] hover:border-[#2F5E4E]'
                }`}
              >
                <LayoutTemplate className="w-3.5 h-3.5" />
                <span>{p.newFromTemplateBtn}</span>
              </button>

              {templatePanelOpen && (
                <div className="fixed sm:absolute left-3 right-3 sm:left-0 sm:right-auto top-auto sm:top-full mt-1.5 sm:w-[460px] max-h-[78vh] overflow-y-auto rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/15 dark:border-white/15 shadow-xl p-4 z-50 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-xs font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                        {p.templateChooserTitle}
                      </h3>
                      <p className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93] mt-0.5">
                        {p.templateChooserDesc}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setTemplatePanelOpen(false)}
                      className="p-1 rounded hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  {renderTemplateChooserCard()}
                </div>
              )}
            </div>

            {renamingHeader ? (
              <div className="inline-flex items-center gap-1">
                <input
                  type="text"
                  autoFocus
                  value={renameHeaderValue}
                  onChange={(e) => setRenameHeaderValue(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      if (renameHeaderValue.trim()) {
                        commit({ conceptTitle: renameHeaderValue.trim() });
                      }
                      setRenamingHeader(false);
                    } else if (e.key === 'Escape') {
                      setRenamingHeader(false);
                    }
                  }}
                  className="w-36 px-2 py-1 rounded bg-white dark:bg-[#232421] border border-[#2F5E4E] text-xs text-[#1E1F1C] dark:text-[#ECEAE4]"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (renameHeaderValue.trim()) {
                      commit({ conceptTitle: renameHeaderValue.trim() });
                    }
                    setRenamingHeader(false);
                  }}
                  className="p-1 rounded bg-[#2F5E4E] text-white cursor-pointer"
                >
                  <Check className="w-3 h-3" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setRenameHeaderValue(preview.conceptTitle);
                  setRenamingHeader(true);
                }}
                title={p.renamePreview}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/15 text-[#4F4D47] dark:text-[#C2BEB5] hover:border-[#2F5E4E] cursor-pointer"
              >
                <Pencil className="w-3 h-3" />
                <span className="hidden md:inline">{p.renamePreview}</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleDuplicateIndependent}
              title={p.duplicatePreview}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/15 text-[#4F4D47] dark:text-[#C2BEB5] hover:border-[#2F5E4E] cursor-pointer"
            >
              <Copy className="w-3 h-3" />
              <span className="hidden lg:inline">{p.duplicatePreview}</span>
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setBranchMenuOpen((v) => !v);
                  setTemplatePanelOpen(false);
                }}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/15 text-[#2F5E4E] dark:text-[#78C4A8] hover:border-[#2F5E4E] cursor-pointer"
              >
                <GitBranch className="w-3 h-3" />
                <span>{p.branchAsIfAu}</span>
                <ChevronDown className="w-3 h-3 opacity-70" />
              </button>

              {branchMenuOpen && (
                <div className="absolute left-0 top-full mt-1 w-52 rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/15 shadow-lg p-1.5 z-40 space-y-1">
                  {BRANCH_TARGET_KINDS.map((bk) => (
                    <button
                      key={bk}
                      type="button"
                      onClick={() => handleBranchAsIfAu(bk)}
                      className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#EBF2EF] dark:hover:bg-[#22352E] cursor-pointer"
                    >
                      {p.canonKinds[bk]}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                const safeName = (preview.conceptTitle || 'preview')
                  .replace(/[\\/:*?"<>|]+/g, '_')
                  .slice(0, 60);
                triggerDownloadTextFile(
                  `${safeName}.preview.json`,
                  JSON.stringify(preview, null, 2),
                  'application/json;charset=utf-8'
                );
              }}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/15 text-[#4F4D47] dark:text-[#C2BEB5] hover:border-[#2F5E4E] cursor-pointer"
            >
              <Download className="w-3 h-3" />
              <span>{p.exportPreviewJson}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                const safeName = (preview.conceptTitle || 'preview')
                  .replace(/[\\/:*?"<>|]+/g, '_')
                  .slice(0, 60);
                const ser = serializeCreativePreviewSnapshot(preview);
                triggerDownloadTextFile(
                  `${safeName}.txt`,
                  ser.plainText,
                  'text/plain;charset=utf-8'
                );
              }}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/15 text-[#4F4D47] dark:text-[#C2BEB5] hover:border-[#2F5E4E] cursor-pointer"
            >
              <Download className="w-3 h-3" />
              <span>{p.exportPreviewTxt}</span>
            </button>

            {confirmDeletePreview ? (
              <span className="inline-flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    onDeletePreview(preview.id);
                    setConfirmDeletePreview(false);
                  }}
                  className="px-2 py-1 rounded bg-red-700 text-white text-[11px] font-medium cursor-pointer"
                >
                  {p.confirmDeleteBtn}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeletePreview(false)}
                  className="px-2 py-1 rounded bg-[#EFECE5] dark:bg-[#2A2C29] text-[11px] cursor-pointer"
                >
                  {p.cancelBtn}
                </button>
              </span>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDeletePreview(true)}
                title={p.deletePreview}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/15 text-[#5D5B55] dark:text-[#A8A49B] hover:text-red-700 dark:hover:text-red-400 cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
                <span className="hidden md:inline">{p.deletePreview}</span>
              </button>
            )}
          </div>
        </div>

        {statusNotice && (
          <div className="rounded-lg bg-[#EBF2EF] dark:bg-[#22352E] border border-[#2F5E4E]/25 px-3 py-1.5 text-xs text-[#2F5E4E] dark:text-[#88C7B0] flex items-center gap-1.5">
            <Check className="w-3.5 h-3.5 shrink-0" />
            <span>{statusNotice}</span>
          </div>
        )}
      </header>

      {effectiveMode === 'ai_summary' && workspaceMode === 'ai' ? (
        <CreativeAiSummaryMode
          canvasItems={canvasItems}
          creativeCanvases={creativeCanvases}
          chatThreads={chatThreads}
          archiveRecords={archiveRecords}
          messageAnnotations={messageAnnotations}
          aiConnections={aiConnections}
          aiFeatureRouting={aiFeatureRouting}
          aiSummaries={aiSummaries}
          onSaveSummary={onSaveSummary}
          onDeleteSummary={onDeleteSummary}
          onNavigateToSettings={onNavigateToSettings}
        />
      ) : (
        <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 py-5 sm:py-7">
          <div className="max-w-4xl mx-auto space-y-6 sm:space-y-8 min-w-0">
            {effectiveMode === 'original' && (
              <p className="text-xs text-[#6E6C66] dark:text-[#9D9A93] break-words">
                {workspaceMode === 'anti_ai' ? p.mode1DescAntiAi : p.mode1Desc}
              </p>
            )}

            {showIsolationBanner && (
              <div className="rounded-xl bg-[#EBF2EF]/80 dark:bg-[#22352E]/65 border border-[#2F5E4E]/25 px-4 py-3 text-xs text-[#244A3D] dark:text-[#9FD7C1] flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-[#2F5E4E] dark:text-[#78C4A8]" />
                <div className="space-y-0.5">
                  {preview.sourcePreviewTitle && (
                    <div className="font-medium">
                      {p.inheritedFromLabel(preview.sourcePreviewTitle)}
                    </div>
                  )}
                  <p className="leading-relaxed opacity-90">{p.canonIsolationHint}</p>
                </div>
              </div>
            )}

            {/* 1. Current Creative Concept */}
            <section className="rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-4 sm:p-6 min-w-0">
              <div className="text-xs font-medium text-[#6E6C66] dark:text-[#9D9A93] mb-2 break-words">
                {p.conceptSectionLabel}
              </div>
              <AutoWrapTitleField
                value={preview.conceptTitle}
                onChange={(nextTitle) => {
                  const edited = Array.from(
                    new Set([
                      ...(preview.userEditedFields ?? []),
                      'conceptTitle' as const,
                    ])
                  );
                  commit({
                    conceptTitle: nextTitle,
                    userEditedFields: edited,
                  });
                }}
                placeholder={p.conceptTitlePlaceholder}
                ariaLabel={p.conceptTitleAria}
                className="w-full min-w-0 block font-editorial text-lg sm:text-xl md:text-2xl font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] bg-transparent border-b border-transparent hover:border-[#1E1F1C]/12 dark:hover:border-white/15 focus:border-[#2F5E4E] focus:outline-none pb-1.5"
              />
              <AutoWrapBodyField
                minRows={3}
                value={preview.conceptSummary}
                onChange={(nextSummary) => {
                  const edited = Array.from(
                    new Set([
                      ...(preview.userEditedFields ?? []),
                      'conceptSummary' as const,
                    ])
                  );
                  commit({
                    conceptSummary: nextSummary,
                    userEditedFields: edited,
                  });
                }}
                placeholder={p.conceptSummaryPlaceholder}
                ariaLabel={p.conceptSummaryAria}
                className="block w-full min-w-0 mt-3 text-[14.5px] leading-relaxed text-[#2D2E2A] dark:text-[#ECEAE4] bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/8 dark:border-white/12 rounded-lg p-3 focus:outline-none focus:border-[#2F5E4E]"
              />
            </section>

            {/* 2. Characters & World Fragments */}
            <section className="rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-4 sm:p-6 min-w-0">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
                <div className="min-w-0">
                  <h3 className="text-base font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] break-words">
                    {p.fragmentsTitle}
                  </h3>
                  <p className="text-xs text-[#6E6C66] dark:text-[#9D9A93] mt-0.5 break-words">
                    {p.fragmentsSubtitle}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 max-w-full shrink-0">
                  <button
                    type="button"
                    onClick={() => addFragment('character')}
                    className="flex items-center gap-1 px-2.5 py-2 md:py-1.5 text-xs font-medium rounded-md bg-[#EFECE5] dark:bg-[#2A2C29] hover:bg-[#E5E0D5] dark:hover:bg-[#353733] text-[#1E1F1C] dark:text-[#ECEAE4] cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 shrink-0" />
                    <span>{p.addCharFragment}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => addFragment('world')}
                    className="flex items-center gap-1 px-2.5 py-2 md:py-1.5 text-xs font-medium rounded-md bg-[#EFECE5] dark:bg-[#2A2C29] hover:bg-[#E5E0D5] dark:hover:bg-[#353733] text-[#1E1F1C] dark:text-[#ECEAE4] cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 shrink-0" />
                    <span>{p.addWorldFragment}</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {preview.fragments.map((frag) => (
                  <div
                    key={frag.id}
                    className="rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/10 dark:border-white/12 p-4 space-y-2 min-w-0"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <select
                        value={frag.kind}
                        onChange={(e) =>
                          updateFragment(frag.id, {
                            kind: e.target.value as CreativeFragment['kind'],
                          })
                        }
                        aria-label={p.fragmentTypeAria}
                        className="text-[11px] font-medium text-[#2F5E4E] dark:text-[#78C4A8] bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/15 rounded px-2 py-1 focus:outline-none max-w-full"
                      >
                        <option value="character">{p.fragmentChar}</option>
                        <option value="world">{p.fragmentWorld}</option>
                        <option value="other">{p.fragmentOther}</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => removeFragment(frag.id)}
                        aria-label={p.deleteFragmentAria}
                        className="p-1.5 text-[#8A8780] hover:text-red-700 dark:hover:text-red-400 cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <AutoWrapTitleField
                      value={frag.name}
                      onChange={(nextName) =>
                        updateFragment(frag.id, { name: nextName })
                      }
                      placeholder={p.fragmentNamePlaceholder}
                      className="w-full min-w-0 block text-sm font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] bg-transparent border-b border-transparent focus:border-[#2F5E4E] focus:outline-none pb-0.5"
                    />
                    <AutoWrapBodyField
                      minRows={3}
                      value={frag.summary}
                      onChange={(nextSummary) =>
                        updateFragment(frag.id, { summary: nextSummary })
                      }
                      placeholder={p.fragmentSummaryPlaceholder}
                      className="block w-full min-w-0 text-xs leading-relaxed text-[#46443F] dark:text-[#D1CEC6] bg-white dark:bg-[#232421] border border-[#1E1F1C]/8 dark:border-white/10 rounded p-2 focus:outline-none focus:border-[#2F5E4E]"
                    />
                    <RelationControlRow
                      relationKind={frag.relationKind}
                      sourcePreviewTitle={frag.sourcePreviewTitle}
                      sharedGroupId={frag.sharedGroupId}
                      onChangeRelation={(nextRel) =>
                        updateFragment(frag.id, {
                          relationKind: nextRel.relationKind,
                          sharedGroupId:
                            nextRel.relationKind === 'shared'
                              ? nextRel.sharedGroupId
                              : undefined,
                          sourcePreviewId: nextRel.clearSource
                            ? undefined
                            : frag.sourcePreviewId,
                          sourcePreviewTitle: nextRel.clearSource
                            ? undefined
                            : frag.sourcePreviewTitle,
                          sourceItemId: nextRel.clearSource
                            ? undefined
                            : frag.sourceItemId,
                        })
                      }
                    />
                  </div>
                ))}
              </div>
            </section>

            {/* 3. Established vs. Undecided Side by Side */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 min-w-0">
              <section className="rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-4 sm:p-5 flex flex-col min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <div className="flex items-center gap-2 min-w-0">
                    <Layers className="w-4 h-4 text-[#2F5E4E] dark:text-[#6BAF96] shrink-0" />
                    <h3 className="text-sm font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] break-words">
                      {p.establishedTitle}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => addListItem('establishedItems', '')}
                    className="text-xs text-[#2F5E4E] dark:text-[#78C4A8] hover:underline flex items-center gap-1 cursor-pointer shrink-0 py-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{p.addItem}</span>
                  </button>
                </div>
                <div className="space-y-3 flex-1 min-w-0">
                  {preview.establishedItems.map((item) => (
                    <div key={item.id} className="space-y-1 min-w-0">
                      <div className="flex items-start gap-2 min-w-0">
                        <AutoWrapBodyField
                          minRows={2}
                          value={item.text}
                          onChange={(nextText) =>
                            updateListItem(
                              'establishedItems',
                              item.id,
                              nextText
                            )
                          }
                          placeholder={p.establishedPlaceholder}
                          className="flex-1 min-w-0 text-xs leading-relaxed text-[#1E1F1C] dark:text-[#ECEAE4] bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/8 dark:border-white/12 rounded-md p-2 focus:outline-none focus:border-[#2F5E4E]"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            removeListItem('establishedItems', item.id)
                          }
                          aria-label={p.deleteItemAria}
                          className="p-2 text-[#8A8780] hover:text-red-700 dark:hover:text-red-400 cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <RelationControlRow
                        relationKind={item.relationKind}
                        sourcePreviewTitle={item.sourcePreviewTitle}
                        sharedGroupId={item.sharedGroupId}
                        onChangeRelation={(nextRel) =>
                          updateListItemRelation('establishedItems', item.id, nextRel)
                        }
                      />
                    </div>
                  ))}
                </div>
              </section>

              <section className="rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-4 sm:p-5 flex flex-col min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <div className="flex items-center gap-2 min-w-0">
                    <FileText className="w-4 h-4 text-[#8C6D3F] shrink-0" />
                    <h3 className="text-sm font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] break-words">
                      {p.undecidedTitle}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => addListItem('undecidedItems', '')}
                    className="text-xs text-[#2F5E4E] dark:text-[#78C4A8] hover:underline flex items-center gap-1 cursor-pointer shrink-0 py-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{p.addItem}</span>
                  </button>
                </div>
                <div className="space-y-3 flex-1 min-w-0">
                  {preview.undecidedItems.map((item) => (
                    <div key={item.id} className="space-y-1 min-w-0">
                      <div className="flex items-start gap-2 min-w-0">
                        <AutoWrapBodyField
                          minRows={2}
                          value={item.text}
                          onChange={(nextText) =>
                            updateListItem(
                              'undecidedItems',
                              item.id,
                              nextText
                            )
                          }
                          placeholder={p.undecidedPlaceholder}
                          className="flex-1 min-w-0 text-xs leading-relaxed text-[#1E1F1C] dark:text-[#ECEAE4] bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/8 dark:border-white/12 rounded-md p-2 focus:outline-none focus:border-[#2F5E4E]"
                        />
                        <button
                          type="button"
                          onClick={() => removeListItem('undecidedItems', item.id)}
                          aria-label={p.deleteItemAria}
                          className="p-2 text-[#8A8780] hover:text-red-700 dark:hover:text-red-400 cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <RelationControlRow
                        relationKind={item.relationKind}
                        sourcePreviewTitle={item.sourcePreviewTitle}
                        sharedGroupId={item.sharedGroupId}
                        onChangeRelation={(nextRel) =>
                          updateListItemRelation('undecidedItems', item.id, nextRel)
                        }
                      />
                    </div>
                  ))}
                </div>
              </section>
            </div>

            {/* 4. Optional Custom Sections (Complete structural freedom) */}
            <section className="rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-4 sm:p-6 min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <h3 className="text-base font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] break-words">
                  {p.customSectionsTitle}
                </h3>
                <button
                  type="button"
                  onClick={addCustomSection}
                  className="text-xs text-[#2F5E4E] dark:text-[#78C4A8] hover:underline flex items-center gap-1 cursor-pointer shrink-0 py-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{p.addCustomSectionBtn}</span>
                </button>
              </div>

              {(preview.customSections ?? []).length > 0 && (
                <div className="space-y-4">
                  {(preview.customSections ?? []).map((sec) => (
                    <div
                      key={sec.id}
                      className="rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/10 dark:border-white/12 p-3.5 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2 min-w-0">
                        <AutoWrapTitleField
                          value={sec.title}
                          onChange={(nextTitle) =>
                            updateCustomSection(sec.id, { title: nextTitle })
                          }
                          placeholder={p.customSectionHeadingPlaceholder}
                          className="flex-1 min-w-0 text-sm font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] bg-transparent border-b border-transparent focus:border-[#2F5E4E] focus:outline-none pb-0.5"
                        />
                        <button
                          type="button"
                          onClick={() => removeCustomSection(sec.id)}
                          aria-label={p.deleteCustomSectionAria}
                          className="p-1.5 text-[#8A8780] hover:text-red-700 dark:hover:text-red-400 cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <AutoWrapBodyField
                        minRows={3}
                        value={sec.content}
                        onChange={(nextContent) =>
                          updateCustomSection(sec.id, { content: nextContent })
                        }
                        placeholder={p.customSectionContentPlaceholder}
                        className="block w-full min-w-0 text-xs leading-relaxed text-[#2D2E2A] dark:text-[#D1CEC6] bg-white dark:bg-[#232421] border border-[#1E1F1C]/8 dark:border-white/10 rounded-md p-2.5 focus:outline-none focus:border-[#2F5E4E]"
                      />
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* 5. Related Images & Materials from Messy Space */}
            <section className="rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-4 sm:p-6 min-w-0">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
                <div className="flex items-center gap-2 min-w-0">
                  <ImageIcon className="w-4 h-4 text-[#4C6473] dark:text-[#7DA4B8] shrink-0" />
                  <h3 className="text-base font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] break-words">
                    {p.mediaTitle}
                  </h3>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <div
                    role="group"
                    aria-label={p.mediaModeAria}
                    className="flex items-center gap-0.5 p-0.5 rounded-lg bg-[#EFECE5] dark:bg-[#171816] border border-[#1E1F1C]/8 dark:border-white/10"
                  >
                    <button
                      type="button"
                      onClick={() => setMediaMode('album')}
                      aria-pressed={activeMediaMode === 'album'}
                      className={`flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                        activeMediaMode === 'album'
                          ? 'bg-white dark:bg-[#2A2C29] text-[#1E1F1C] dark:text-[#ECEAE4] shadow-xs'
                          : 'text-[#5D5B55] dark:text-[#9D9A93] hover:text-[#1E1F1C] dark:hover:text-white'
                      }`}
                    >
                      <LayoutGrid className="w-3.5 h-3.5" />
                      <span>{p.mediaAlbumMode}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setMediaMode('captions')}
                      aria-pressed={activeMediaMode === 'captions'}
                      className={`flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                        activeMediaMode === 'captions'
                          ? 'bg-white dark:bg-[#2A2C29] text-[#1E1F1C] dark:text-[#ECEAE4] shadow-xs'
                          : 'text-[#5D5B55] dark:text-[#9D9A93] hover:text-[#1E1F1C] dark:hover:text-white'
                      }`}
                    >
                      <List className="w-3.5 h-3.5" />
                      <span>{p.mediaCaptionsMode}</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowLinkPicker((prev) => !prev)}
                    className="px-3 py-2 md:py-1.5 text-xs font-medium rounded-md bg-[#EFECE5] dark:bg-[#2A2C29] hover:bg-[#E5E0D5] dark:hover:bg-[#353733] text-[#1E1F1C] dark:text-[#ECEAE4] cursor-pointer shrink-0"
                  >
                    {showLinkPicker ? p.donePickingBtn : p.pickFromSpaceBtn}
                  </button>
                </div>
              </div>

              {showLinkPicker && (
                <div className="mb-4 p-3 rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/10 dark:border-white/12 space-y-2">
                  <div className="text-xs font-medium text-[#4F4D47] dark:text-[#C2BEB5] break-words">
                    {p.pickFromSpacePrompt}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto">
                    {canvasItems.map((ci) => {
                      const checked = preview.linkedCanvasItemIds.includes(
                        ci.id
                      );
                      const spaceTitle = ci.spaceId
                        ? spaceNameMap.get(ci.spaceId)
                        : undefined;
                      return (
                        <label
                          key={ci.id}
                          className="flex items-center gap-2 px-2.5 py-2 rounded bg-white dark:bg-[#232421] border border-[#1E1F1C]/8 dark:border-white/10 text-xs cursor-pointer min-w-0"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleLinkedCanvasItem(ci.id)}
                            className="accent-[#2F5E4E] shrink-0"
                          />
                          <span className="break-words text-[#1E1F1C] dark:text-[#ECEAE4] flex-1 min-w-0">
                            {spaceTitle ? `[${spaceTitle}] ` : ''}
                            {ci.title || ci.fileName || t.app.unnamedItem}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}

              {linkedCanvasItems.length === 0 ? (
                <p className="text-xs text-[#6E6C66] dark:text-[#9D9A93] py-3 break-words">
                  {p.noLinkedMedia}
                </p>
              ) : activeMediaMode === 'album' ? (
                <div className="space-y-4">
                  {linkedImageItems.length > 0 && (
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5 sm:gap-3">
                      {linkedImageItems.map((ci, idx) => (
                        <AlbumImageTile
                          key={ci.id}
                          item={ci}
                          onOpenViewer={() => setLightboxIndex(idx)}
                          onUnlink={() => toggleLinkedCanvasItem(ci.id)}
                        />
                      ))}
                    </div>
                  )}

                  {linkedNonImageItems.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {linkedNonImageItems.map((ci) => (
                        <div
                          key={ci.id}
                          className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/10 dark:border-white/12 min-w-0"
                        >
                          <button
                            type="button"
                            onClick={() => onJumpToCanvasItem(ci.id)}
                            className="flex items-start lg:items-center gap-2 text-xs font-medium text-[#1E1F1C] dark:text-[#ECEAE4] hover:text-[#2F5E4E] dark:hover:text-[#78C4A8] min-w-0 flex-1 text-left cursor-pointer"
                          >
                            <FileText className="w-3.5 h-3.5 mt-0.5 lg:mt-0 shrink-0 text-[#4C6473] dark:text-[#7DA4B8]" />
                            <span className="break-words wrap-anywhere leading-snug lg:truncate">
                              {ci.title || ci.fileName || t.app.unnamedItem}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleLinkedCanvasItem(ci.id)}
                            className="text-[11px] text-[#7A7770] dark:text-[#9D9A93] hover:text-red-700 dark:hover:text-red-400 shrink-0 cursor-pointer"
                          >
                            {p.removeMediaLink}
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
                  {linkedCanvasItems.map((ci) => (
                    <CanvasMediaCard
                      key={ci.id}
                      item={ci}
                      onOpenViewer={
                        ci.type === 'image' && ci.blob
                          ? () => openLightboxForItem(ci.id)
                          : undefined
                      }
                      onJump={() => onJumpToCanvasItem(ci.id)}
                      onUnlink={() => toggleLinkedCanvasItem(ci.id)}
                    />
                  ))}
                </div>
              )}
            </section>

            {/* 6. Open Questions Worth Exploring */}
            <section className="rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/10 p-4 sm:p-6 min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-2 min-w-0">
                  <HelpCircle className="w-4 h-4 text-[#2F5E4E] dark:text-[#6BAF96] shrink-0" />
                  <h3 className="text-base font-semibold text-[#1E1F1C] dark:text-[#ECEAE4] break-words">
                    {p.openQuestionsTitle}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => addListItem('openQuestions', '')}
                  className="text-xs text-[#2F5E4E] dark:text-[#78C4A8] hover:underline flex items-center gap-1 cursor-pointer shrink-0 py-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{p.addQuestionBtn}</span>
                </button>
              </div>

              <div className="space-y-3">
                {preview.openQuestions.map((item) => (
                  <div key={item.id} className="space-y-1 min-w-0">
                    <div className="flex items-start gap-2 min-w-0">
                      <AutoWrapBodyField
                        minRows={2}
                        value={item.text}
                        onChange={(nextText) =>
                          updateListItem('openQuestions', item.id, nextText)
                        }
                        placeholder={
                          workspaceMode === 'anti_ai'
                            ? p.questionPlaceholderAntiAi
                            : p.questionPlaceholder
                        }
                        className="flex-1 min-w-0 text-[13px] leading-relaxed text-[#1E1F1C] dark:text-[#ECEAE4] bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/8 dark:border-white/12 rounded-md p-2.5 focus:outline-none focus:border-[#2F5E4E]"
                      />
                      <button
                        type="button"
                        onClick={() => removeListItem('openQuestions', item.id)}
                        aria-label={p.deleteQuestionAria}
                        className="p-2 text-[#8A8780] hover:text-red-700 dark:hover:text-red-400 cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <RelationControlRow
                      relationKind={item.relationKind}
                      sourcePreviewTitle={item.sourcePreviewTitle}
                      sharedGroupId={item.sharedGroupId}
                      onChangeRelation={(nextRel) =>
                        updateListItemRelation('openQuestions', item.id, nextRel)
                      }
                    />
                  </div>
                ))}
              </div>
            </section>
          </div>
        </div>
      )}

      {lightboxIndex !== null && linkedImageItems.length > 0 && (
        <ImageLightboxModal
          items={linkedImageItems}
          activeIndex={lightboxIndex}
          onChangeIndex={setLightboxIndex}
          onJump={onJumpToCanvasItem}
          onUnlink={toggleLinkedCanvasItem}
          onClose={() => setLightboxIndex(null)}
        />
      )}
    </div>
  );
};
