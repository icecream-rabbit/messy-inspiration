import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignHorizontalJustifyCenter,
  AlignLeft,
  AlignRight,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignVerticalJustifyCenter,
  Archive,
  ArchiveRestore,
  ArrowDown,
  ArrowDownToLine,
  ArrowUp,
  ArrowUpRight,
  ArrowUpToLine,
  Check,
  ChevronDown,
  ClipboardPaste,
  Copy,
  Crop,
  Download,
  Eraser,
  FileText,
  FlipHorizontal2,
  FlipVertical2,
  Focus,
  Frame as FrameIcon,
  Group,
  Hand,
  Highlighter,
  History,
  Image as ImageIcon,
  ImagePlus,
  Layers,
  LayoutTemplate,
  Link2,
  Loader2,
  Lock,
  Maximize2,
  Minus,
  MoreHorizontal,
  MousePointer2,
  Palette,
  PenTool,
  Pencil,
  Plus,
  Redo2,
  Shield,
  ShieldOff,
  SlidersHorizontal,
  Sparkles,
  Spline,
  Square,
  StickyNote,
  Trash2,
  Type as TypeIcon,
  Undo2,
  Ungroup,
  Unlock,
  Upload,
  X,
} from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext';
import {
  CanvasElementPresetKind,
  CanvasItem,
  ContentStatus,
  CreativeCanvasBackground,
  CreativeCanvasConnection,
  CreativeCanvasDoc,
  CreativeCanvasElement,
  CreativeCanvasExportArea,
  CreativeCanvasImageMask,
  CreativeCanvasShapeStyleMode,
  CreativeCanvasShapeType,
  CreativeCanvasStroke,
  CreativeCanvasStrokePoint,
  CreativeCanvasViewport,
  MessySpaceDoc,
  PersonalTemplateDoc,
  WorkspaceMode,
} from '../../types/models';
import {
  DEFAULT_BUDDY_ID,
  isResourceAuthorisedForBuddy,
} from '../../services/buddyContextService';
import {
  computeBoundingBox,
  parseCreativeCanvasImport,
  resolveConnectionEndpoints,
} from '../../services/creativeCanvasExport';
import {
  CreativeCanvasTemplateId,
  createCanvasFromTemplate,
} from '../../services/canvasTemplates';
import {
  ALL_CANVAS_PRESET_KINDS,
  createCanvasPresetElement,
} from '../../services/canvasElementPresets';
import {
  createCanvasPersonalTemplate,
  instantiateCanvasFromPersonalTemplate,
  instantiateTemplateElementsAtPoint,
  parsePersonalTemplateImport,
  triggerDownloadPersonalTemplate,
} from '../../services/personalTemplates';
import {
  extractDominantColorsFromBlob,
  loadSavedCustomColors,
  removeCustomColor,
  saveCustomColor,
} from '../../utils/canvasColorExtract';
import {
  CANVAS_BACKGROUND_PRESET_GROUPS,
  hexToRgbaCss,
  resolveCanvasBackgroundInfo,
} from '../../utils/canvasColors';
import {
  SHAPE_LIBRARY_GROUPS,
  getDefaultShapeSize,
  isOpenStrokeShape,
  isSquareAspectShape,
} from '../../utils/canvasShapes';
import { formatRelativeOrDate } from '../../utils/formatters';
import { CanvasElementNode } from './CanvasElementNode';
import { CanvasMinimap } from './CanvasMinimap';
import { ColorPickerPanel } from './ColorPickerPanel';
import { CreativeCanvasExportModal } from './CreativeCanvasExportModal';
import { ImageCropModal } from './ImageCropModal';
import { MessySpaceImportModal } from './MessySpaceImportModal';
import { MobileCanvasElementEditor } from './MobileCanvasElementEditor';
import { ShapeIconPreview } from './ShapeSvg';

type ToolMode =
  | 'select'
  | 'pan'
  | 'pen'
  | 'pencil'
  | 'highlighter'
  | 'eraser'
  | 'sticky'
  | 'text'
  | 'shape'
  | 'line'
  | 'arrow'
  | 'connector'
  | 'frame';

interface CreativeCanvasViewProps {
  workspaceMode?: WorkspaceMode;
  canvases: CreativeCanvasDoc[];
  activeCanvasId: string;
  messyItems: CanvasItem[];
  messySpaces?: MessySpaceDoc[];
  personalTemplates?: PersonalTemplateDoc[];
  onSavePersonalTemplate?: (tpl: PersonalTemplateDoc) => void;
  onDeletePersonalTemplate?: (id: string) => void;
  onSelectCanvas: (id: string) => void;
  onCreateCanvas: (canvas: CreativeCanvasDoc) => void;
  onSaveCanvas: (canvas: CreativeCanvasDoc) => Promise<void> | void;
  onDeleteCanvas: (id: string) => void;
  onJumpToMessyItem: (itemId: string) => void;
}

type DrawingToolKey = 'pen' | 'pencil' | 'highlighter';

interface DrawingToolPref {
  color: string;
  size: number;
  opacity: number;
}

const DEFAULT_DRAWING_PREFS: Record<DrawingToolKey, DrawingToolPref> = {
  pen: { color: '#1E1F1C', size: 3, opacity: 1 },
  pencil: { color: '#4F4D47', size: 2.5, opacity: 0.8 },
  highlighter: { color: '#EAB308', size: 8, opacity: 0.38 },
};

interface HistorySnapshot {
  title: string;
  background: CreativeCanvasBackground;
  backgroundColor?: string;
  elements: CreativeCanvasElement[];
  strokes: CreativeCanvasStroke[];
  connections: CreativeCanvasConnection[];
}

function pointToSegmentDist(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function buildLiveStrokePath(stroke: CreativeCanvasStroke): string {
  const pts = stroke.points;
  if (pts.length === 0) return '';
  if (pts.length === 1) {
    return `M ${pts[0].x} ${pts[0].y} L ${pts[0].x + 0.1} ${pts[0].y}`;
  }
  let d = `M ${pts[0].x} ${pts[0].y}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const mx = (pts[i].x + pts[i + 1].x) / 2;
    const my = (pts[i].y + pts[i + 1].y) / 2;
    d += ` Q ${pts[i].x} ${pts[i].y} ${mx} ${my}`;
  }
  const last = pts[pts.length - 1];
  d += ` L ${last.x} ${last.y}`;
  return d;
}

function getStrokeBounds(stroke: CreativeCanvasStroke) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const pt of stroke.points) {
    if (pt.x < minX) minX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y > maxY) maxY = pt.y;
  }
  return { minX, minY, maxX, maxY };
}

export const CreativeCanvasView: React.FC<CreativeCanvasViewProps> = ({
  workspaceMode = 'anti_ai',
  canvases,
  activeCanvasId,
  messyItems,
  messySpaces = [],
  personalTemplates = [],
  onSavePersonalTemplate,
  onDeletePersonalTemplate,
  onSelectCanvas,
  onCreateCanvas,
  onSaveCanvas,
  onDeleteCanvas,
  onJumpToMessyItem,
}) => {
  const { language, t } = useI18n();
  const c = t.creativeCanvas;

  const [canvasFilter, setCanvasFilter] = useState<'active' | 'archived'>('active');

  const activeCanvases = useMemo(
    () => canvases.filter((cv) => !cv.isArchived),
    [canvases]
  );
  const archivedCanvases = useMemo(
    () => canvases.filter((cv) => Boolean(cv.isArchived)),
    [canvases]
  );
  const displayedCanvases = useMemo(() => {
    if (canvasFilter === 'archived' && archivedCanvases.length > 0) {
      return archivedCanvases;
    }
    return activeCanvases.length > 0 ? activeCanvases : canvases;
  }, [canvasFilter, archivedCanvases, activeCanvases, canvases]);

  const propDoc =
    canvases.find((cv) => cv.id === activeCanvasId) ?? displayedCanvases[0] ?? canvases[0] ?? null;

  const [doc, setDoc] = useState<CreativeCanvasDoc | null>(propDoc);
  const docRef = useRef<CreativeCanvasDoc | null>(doc);
  docRef.current = doc;

  const [tool, setTool] = useState<ToolMode>('select');
  const [shapeKind, setShapeKind] = useState<CreativeCanvasShapeType>('rounded_rect');
  const [drawingPrefs, setDrawingPrefs] =
    useState<Record<DrawingToolKey, DrawingToolPref>>(DEFAULT_DRAWING_PREFS);
  const [strokeColor, setStrokeColor] = useState('#1E1F1C');
  const [strokeSize, setStrokeSize] = useState(3);
  const [drawOpacity, setDrawOpacity] = useState(1);
  const [fillColor, setFillColor] = useState('#FAF0CA');
  const [fillOpacity, setFillOpacity] = useState(1);
  const [shapeStyleMode, setShapeStyleMode] =
    useState<CreativeCanvasShapeStyleMode>('filled_outline');
  const [textColorPref, setTextColorPref] = useState('#1E1F1C');
  const [fontSize, setFontSize] = useState(14);
  const [textAlign, setTextAlign] = useState<'left' | 'center' | 'right'>('left');

  const [selectedElementIds, setSelectedElementIds] = useState<string[]>([]);
  const [selectedStrokeIds, setSelectedStrokeIds] = useState<string[]>([]);
  const [selectedConnectionIds, setSelectedConnectionIds] = useState<string[]>([]);

  const [clipboardData, setClipboardData] = useState<{
    elements: CreativeCanvasElement[];
    strokes: CreativeCanvasStroke[];
  }>({ elements: [], strokes: [] });
  const [previousViewports, setPreviousViewports] = useState<CreativeCanvasViewport[]>([]);

  const [marquee, setMarquee] = useState<{
    startX: number;
    startY: number;
    currentX: number;
    currentY: number;
  } | null>(null);
  const [draftConnection, setDraftConnection] = useState<CreativeCanvasConnection | null>(
    null
  );
  const [spacePressed, setSpacePressed] = useState(false);

  // Autosave indicator state
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'error'>('saved');

  // Modals, Popovers & Mobile sheets
  const [editingCanvasTitle, setEditingCanvasTitle] = useState(false);
  const [confirmDeleteCanvas, setConfirmDeleteCanvas] = useState(false);
  const [exportModalState, setExportModalState] = useState<{
    open: boolean;
    initialArea?: CreativeCanvasExportArea;
  }>({ open: false });
  const [messyImportOpen, setMessyImportOpen] = useState(false);
  const [mobileToolsDrawerOpen, setMobileToolsDrawerOpen] = useState(false);
  const [mobileStyleSheetOpen, setMobileStyleSheetOpen] = useState(false);
  const [mobileEditElementId, setMobileEditElementId] = useState<string | null>(null);
  const [layersPopoverOpen, setLayersPopoverOpen] = useState(false);
  const [templatePopoverOpen, setTemplatePopoverOpen] = useState(false);
  const [presetPopoverOpen, setPresetPopoverOpen] = useState(false);
  const [personalTplName, setPersonalTplName] = useState('');
  const [confirmDeleteTplId, setConfirmDeleteTplId] = useState<string | null>(null);
  const [palettePopoverOpen, setPalettePopoverOpen] = useState(false);
  const [bgPopoverOpen, setBgPopoverOpen] = useState(false);
  const [bgCustomPickerOpen, setBgCustomPickerOpen] = useState(false);
  const [shapePickerOpen, setShapePickerOpen] = useState(false);
  const [minimapCollapsed, setMinimapCollapsed] = useState<boolean>(() => {
    try {
      return window.innerWidth < 768;
    } catch {
      return false;
    }
  });
  const [cropTargetId, setCropTargetId] = useState<string | null>(null);
  const [replaceTargetId, setReplaceTargetId] = useState<string | null>(null);
  const [renameTarget, setRenameTarget] = useState<{
    id: string;
    value: string;
  } | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    targetType: 'element' | 'stroke' | 'canvas';
    targetId?: string;
  } | null>(null);

  // Colour palette state
  const [savedCustomColors, setSavedCustomColors] = useState<string[]>(() =>
    loadSavedCustomColors()
  );
  const [extractedColors, setExtractedColors] = useState<string[]>([]);
  const [extractingPalette, setExtractingPalette] = useState(false);
  const [paletteTarget, setPaletteTarget] = useState<'stroke' | 'fill' | 'text'>('stroke');

  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);

  // Undo / Redo stacks
  const pastRef = useRef<HistorySnapshot[]>([]);
  const futureRef = useRef<HistorySnapshot[]>([]);
  const [historyCounts, setHistoryCounts] = useState({ undo: 0, redo: 0 });

  // Refs for DOM / Touch / Live Ink
  const stageRef = useRef<HTMLDivElement>(null);
  const liveInkCanvasRef = useRef<HTMLCanvasElement>(null);
  const activeStrokePtsRef = useRef<CreativeCanvasStrokePoint[]>([]);
  const activeTouchesRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchSnapshotRef = useRef<{
    dist: number;
    cx: number;
    cy: number;
  } | null>(null);
  const longPressTimerRef = useRef<number | null>(null);

  const imageUploadRef = useRef<HTMLInputElement>(null);
  const replaceImageInputRef = useRef<HTMLInputElement>(null);
  const fileUploadRef = useRef<HTMLInputElement>(null);
  const jsonImportRef = useRef<HTMLInputElement>(null);
  const personalTplImportRef = useRef<HTMLInputElement>(null);
  const saveTimerRef = useRef<number | null>(null);
  const dirtyDocRef = useRef<CreativeCanvasDoc | null>(null);

  const canvasPersonalTemplates = useMemo(
    () =>
      personalTemplates.filter(
        (tpl) =>
          tpl.scope === 'creative_canvas' || tpl.scope === 'creative_canvas_element'
      ),
    [personalTemplates]
  );

  const messyById = useMemo(
    () => new Map(messyItems.map((it) => [it.id, it])),
    [messyItems]
  );

  const persistImmediately = useCallback(
    async (targetDoc: CreativeCanvasDoc) => {
      setSaveState('saving');
      try {
        await Promise.resolve(onSaveCanvas(targetDoc));
        setSaveState('saved');
      } catch {
        setSaveState('error');
        setStatusNotice(t.sync.storageQuotaError);
      }
    },
    [onSaveCanvas, t.sync.storageQuotaError]
  );

  // Keep canvasFilter aligned with selected doc archive state if switched externally
  useEffect(() => {
    if (propDoc?.isArchived) {
      setCanvasFilter('archived');
    } else if (propDoc && !propDoc.isArchived && canvasFilter === 'archived' && archivedCanvases.length === 0) {
      setCanvasFilter('active');
    }
  }, [propDoc, canvasFilter, archivedCanvases.length]);

  // Sync when switching canvas or receiving external updates
  useEffect(() => {
    if (!propDoc) {
      dirtyDocRef.current = null;
      setDoc(null);
      return;
    }
    if (!docRef.current || docRef.current.id !== propDoc.id) {
      if (dirtyDocRef.current) {
        void persistImmediately(dirtyDocRef.current);
        dirtyDocRef.current = null;
      }
      setDoc(propDoc);
      setSelectedElementIds([]);
      setSelectedStrokeIds([]);
      setSelectedConnectionIds([]);
      setPreviousViewports([]);
      setContextMenu(null);
      setLayersPopoverOpen(false);
      pastRef.current = [];
      futureRef.current = [];
      setHistoryCounts({ undo: 0, redo: 0 });
    } else if (!dirtyDocRef.current && propDoc.updatedAt > docRef.current.updatedAt) {
      setDoc(propDoc);
    }
  }, [propDoc, persistImmediately]);

  useEffect(() => {
    const flushOnUnload = () => {
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      if (dirtyDocRef.current) {
        void onSaveCanvas(dirtyDocRef.current);
        dirtyDocRef.current = null;
      }
    };
    window.addEventListener('beforeunload', flushOnUnload);
    return () => {
      window.removeEventListener('beforeunload', flushOnUnload);
      flushOnUnload();
    };
  }, [onSaveCanvas]);

  const schedulePersist = useCallback(
    (nextDoc: CreativeCanvasDoc) => {
      dirtyDocRef.current = nextDoc;
      setSaveState('saving');
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = window.setTimeout(() => {
        if (dirtyDocRef.current) {
          const toSave = dirtyDocRef.current;
          dirtyDocRef.current = null;
          void persistImmediately(toSave);
        }
      }, 280);
    },
    [persistImmediately]
  );

  const updateStrokeColor = useCallback(
    (hex: string) => {
      setStrokeColor(hex);
      if (tool === 'pen' || tool === 'pencil' || tool === 'highlighter') {
        setDrawingPrefs((prev) => ({
          ...prev,
          [tool]: { ...prev[tool], color: hex },
        }));
      }
    },
    [tool]
  );

  const updateStrokeSize = useCallback(
    (size: number) => {
      setStrokeSize(size);
      if (tool === 'pen' || tool === 'pencil' || tool === 'highlighter') {
        setDrawingPrefs((prev) => ({
          ...prev,
          [tool]: { ...prev[tool], size },
        }));
      }
    },
    [tool]
  );

  const updateDrawOpacity = useCallback(
    (alpha: number) => {
      setDrawOpacity(alpha);
      if (tool === 'pen' || tool === 'pencil' || tool === 'highlighter') {
        setDrawingPrefs((prev) => ({
          ...prev,
          [tool]: { ...prev[tool], opacity: alpha },
        }));
      }
    },
    [tool]
  );

  const handleSelectTool = (nextTool: ToolMode) => {
    setTool(nextTool);
    if (nextTool === 'pen' || nextTool === 'pencil' || nextTool === 'highlighter') {
      const pref = drawingPrefs[nextTool];
      setStrokeColor(pref.color);
      setStrokeSize(pref.size);
      setDrawOpacity(pref.opacity);
    }
    if (nextTool !== 'shape') {
      setShapePickerOpen(false);
    }
    setContextMenu(null);
  };

  const pushHistory = useCallback((snapshotSource: CreativeCanvasDoc) => {
    pastRef.current = [
      ...pastRef.current.slice(-39),
      {
        title: snapshotSource.title,
        background: snapshotSource.background,
        backgroundColor: snapshotSource.backgroundColor,
        elements: snapshotSource.elements,
        strokes: snapshotSource.strokes,
        connections: snapshotSource.connections,
      },
    ];
    futureRef.current = [];
    setHistoryCounts({ undo: pastRef.current.length, redo: 0 });
  }, []);

  const commitDocUpdate = useCallback(
    (
      updater: (prev: CreativeCanvasDoc) => CreativeCanvasDoc,
      recordHistory = true
    ) => {
      setDoc((prev) => {
        if (!prev) return prev;
        if (recordHistory) {
          pushHistory(prev);
        }
        const next = updater(prev);
        const stamped: CreativeCanvasDoc = {
          ...next,
          origin: next.origin === 'imported' ? 'imported' : 'user',
          updatedAt: Date.now(),
        };
        schedulePersist(stamped);
        return stamped;
      });
    },
    [pushHistory, schedulePersist]
  );

  const handleUndo = useCallback(() => {
    if (!docRef.current || pastRef.current.length === 0) return;
    const prevSnap = pastRef.current[pastRef.current.length - 1];
    pastRef.current = pastRef.current.slice(0, -1);
    futureRef.current = [
      {
        title: docRef.current.title,
        background: docRef.current.background,
        backgroundColor: docRef.current.backgroundColor,
        elements: docRef.current.elements,
        strokes: docRef.current.strokes,
        connections: docRef.current.connections,
      },
      ...futureRef.current.slice(0, 39),
    ];
    setHistoryCounts({
      undo: pastRef.current.length,
      redo: futureRef.current.length,
    });
    const nextDoc: CreativeCanvasDoc = {
      ...docRef.current,
      ...prevSnap,
      updatedAt: Date.now(),
    };
    setDoc(nextDoc);
    schedulePersist(nextDoc);
  }, [schedulePersist]);

  const handleRedo = useCallback(() => {
    if (!docRef.current || futureRef.current.length === 0) return;
    const nextSnap = futureRef.current[0];
    futureRef.current = futureRef.current.slice(1);
    pastRef.current = [
      ...pastRef.current.slice(-39),
      {
        title: docRef.current.title,
        background: docRef.current.background,
        backgroundColor: docRef.current.backgroundColor,
        elements: docRef.current.elements,
        strokes: docRef.current.strokes,
        connections: docRef.current.connections,
      },
    ];
    setHistoryCounts({
      undo: pastRef.current.length,
      redo: futureRef.current.length,
    });
    const nextDoc: CreativeCanvasDoc = {
      ...docRef.current,
      ...nextSnap,
      updatedAt: Date.now(),
    };
    setDoc(nextDoc);
    schedulePersist(nextDoc);
  }, [schedulePersist]);

  const showTempNotice = useCallback((msg: string) => {
    setStatusNotice(msg);
    window.setTimeout(() => setStatusNotice(null), 3200);
  }, []);

  const screenToCanvas = useCallback((clientX: number, clientY: number) => {
    const stage = stageRef.current;
    const current = docRef.current;
    if (!stage || !current) return { x: 0, y: 0 };
    const rect = stage.getBoundingClientRect();
    const { x: panX, y: panY, zoom } = current.viewport;
    return {
      x: (clientX - rect.left - panX) / zoom,
      y: (clientY - rect.top - panY) / zoom,
    };
  }, []);

  const updateViewport = useCallback(
    (
      nextViewport: CreativeCanvasViewport,
      savePrevious = false
    ) => {
      setDoc((prev) => {
        if (!prev) return prev;
        if (savePrevious) {
          setPreviousViewports((stack) => [...stack.slice(-9), prev.viewport]);
        }
        const nextDoc = { ...prev, viewport: nextViewport };
        schedulePersist(nextDoc);
        return nextDoc;
      });
    },
    [schedulePersist]
  );

  const handleZoomAt = useCallback(
    (targetZoom: number, pivotClientX?: number, pivotClientY?: number) => {
      const stage = stageRef.current;
      const current = docRef.current;
      if (!stage || !current) return;
      const rect = stage.getBoundingClientRect();
      const clampedZoom = Math.max(0.2, Math.min(3, Number(targetZoom.toFixed(3))));
      const px = (pivotClientX ?? rect.left + rect.width / 2) - rect.left;
      const py = (pivotClientY ?? rect.top + rect.height / 2) - rect.top;
      const oldZoom = current.viewport.zoom || 1;
      const worldX = (px - current.viewport.x) / oldZoom;
      const worldY = (py - current.viewport.y) / oldZoom;
      updateViewport({
        zoom: clampedZoom,
        x: px - worldX * clampedZoom,
        y: py - worldY * clampedZoom,
      });
    },
    [updateViewport]
  );

  const handleFitToContent = useCallback(() => {
    const stage = stageRef.current;
    const current = docRef.current;
    if (!stage || !current) return;
    const rect = stage.getBoundingClientRect();
    const bounds = computeBoundingBox(
      current.elements,
      current.strokes,
      current.connections,
      current.elements,
      56
    );
    const zoomX = rect.width / bounds.width;
    const zoomY = rect.height / bounds.height;
    const nextZoom = Math.max(0.2, Math.min(1.5, Math.min(zoomX, zoomY)));
    const nextPanX = (rect.width - bounds.width * nextZoom) / 2 - bounds.x * nextZoom;
    const nextPanY = (rect.height - bounds.height * nextZoom) / 2 - bounds.y * nextZoom;
    updateViewport({ zoom: nextZoom, x: nextPanX, y: nextPanY }, true);
  }, [updateViewport]);

  const handleZoomToSelection = useCallback(() => {
    const stage = stageRef.current;
    const current = docRef.current;
    if (!stage || !current) return;
    const selEls = current.elements.filter((el) => selectedElementIds.includes(el.id));
    const selSts = current.strokes.filter((st) => selectedStrokeIds.includes(st.id));
    const selCns = current.connections.filter((cn) =>
      selectedConnectionIds.includes(cn.id)
    );
    if (selEls.length + selSts.length + selCns.length === 0) return;
    const rect = stage.getBoundingClientRect();
    const bounds = computeBoundingBox(selEls, selSts, selCns, current.elements, 48);
    const zoomX = rect.width / bounds.width;
    const zoomY = rect.height / bounds.height;
    const nextZoom = Math.max(0.25, Math.min(2.2, Math.min(zoomX, zoomY)));
    const nextPanX = (rect.width - bounds.width * nextZoom) / 2 - bounds.x * nextZoom;
    const nextPanY = (rect.height - bounds.height * nextZoom) / 2 - bounds.y * nextZoom;
    updateViewport({ zoom: nextZoom, x: nextPanX, y: nextPanY }, true);
  }, [selectedElementIds, selectedStrokeIds, selectedConnectionIds, updateViewport]);

  const handleReturnPreviousView = useCallback(() => {
    setPreviousViewports((stack) => {
      if (stack.length === 0) return stack;
      const prevVp = stack[stack.length - 1];
      updateViewport(prevVp, false);
      return stack.slice(0, -1);
    });
  }, [updateViewport]);

  const handleMinimapPan = useCallback(
    (worldX: number, worldY: number) => {
      const stage = stageRef.current;
      const current = docRef.current;
      if (!stage || !current) return;
      const rect = stage.getBoundingClientRect();
      const zoom = current.viewport.zoom || 1;
      updateViewport({
        zoom,
        x: rect.width / 2 - worldX * zoom,
        y: rect.height / 2 - worldY * zoom,
      });
    },
    [updateViewport]
  );

  const getNextZIndex = (d: CreativeCanvasDoc) => {
    const elMax = d.elements.reduce((m, e) => Math.max(m, e.zIndex), 0);
    const stMax = d.strokes.reduce((m, s) => Math.max(m, s.zIndex), 0);
    const cnMax = d.connections.reduce((m, cItem) => Math.max(m, cItem.zIndex), 0);
    return Math.max(elMax, stMax, cnMax, 0) + 1;
  };

  // Multi-canvas Actions
  const handleCreateCanvasByTemplate = (templateId: CreativeCanvasTemplateId) => {
    const templateLabel = c.templates[templateId];
    const baseTitle =
      templateId === 'blank'
        ? `${c.untitledCanvas} ${canvases.length + 1}`
        : `${templateLabel} ${canvases.length + 1}`;
    const created = createCanvasFromTemplate(templateId, language, baseTitle);
    setCanvasFilter('active');
    setTemplatePopoverOpen(false);
    onCreateCanvas(created);
    onSelectCanvas(created.id);
  };

  const handleInsertElementPreset = useCallback(
    (kind: CanvasElementPresetKind) => {
      if (!docRef.current) return;
      const stage = stageRef.current;
      const center = stage
        ? screenToCanvas(
            stage.getBoundingClientRect().left + stage.clientWidth * 0.42,
            stage.getBoundingClientRect().top + stage.clientHeight * 0.36
          )
        : { x: 220, y: 180 };
      const stagger = (docRef.current.elements.length % 5) * 18;
      const presetEl = createCanvasPresetElement({
        kind,
        language,
        x: Math.round(center.x - 120 + stagger),
        y: Math.round(center.y - 80 + stagger),
        zIndex: getNextZIndex(docRef.current),
      });
      commitDocUpdate((prev) => ({
        ...prev,
        elements: [...prev.elements, presetEl],
      }));
      setSelectedElementIds([presetEl.id]);
      setSelectedStrokeIds([]);
      setSelectedConnectionIds([]);
      setTool('select');
      setPresetPopoverOpen(false);
    },
    [commitDocUpdate, language, screenToCanvas]
  );

  const handleSaveAsPersonalTemplate = useCallback(
    (selectionOnly: boolean) => {
      if (!docRef.current || !onSavePersonalTemplate) return;
      const chosenName =
        personalTplName.trim() ||
        (selectionOnly ? `${docRef.current.title} (${c.selectedCount(selectedElementIds.length)})` : docRef.current.title);
      const tpl = createCanvasPersonalTemplate(
        chosenName,
        docRef.current,
        selectionOnly ? selectedElementIds : undefined
      );
      onSavePersonalTemplate(tpl);
      setPersonalTplName('');
      showTempNotice(c.savedTemplateSuccess(tpl.title));
    },
    [c, onSavePersonalTemplate, personalTplName, selectedElementIds, showTempNotice]
  );

  const handleCreateCanvasFromPersonalTemplate = useCallback(
    (tpl: PersonalTemplateDoc) => {
      const created = instantiateCanvasFromPersonalTemplate(tpl);
      setCanvasFilter('active');
      setTemplatePopoverOpen(false);
      onCreateCanvas(created);
      onSelectCanvas(created.id);
    },
    [onCreateCanvas, onSelectCanvas]
  );

  const handleInsertPersonalTemplateElements = useCallback(
    (tpl: PersonalTemplateDoc) => {
      if (!docRef.current) return;
      const stage = stageRef.current;
      const center = stage
        ? screenToCanvas(
            stage.getBoundingClientRect().left + stage.clientWidth * 0.38,
            stage.getBoundingClientRect().top + stage.clientHeight * 0.32
          )
        : { x: 200, y: 160 };
      const elementsToAdd = instantiateTemplateElementsAtPoint(
        tpl,
        center.x - 100,
        center.y - 60,
        getNextZIndex(docRef.current)
      );
      if (elementsToAdd.length === 0) return;
      commitDocUpdate((prev) => ({
        ...prev,
        elements: [...prev.elements, ...elementsToAdd],
      }));
      setSelectedElementIds(elementsToAdd.map((e) => e.id));
      setSelectedStrokeIds([]);
      setSelectedConnectionIds([]);
      setTool('select');
      setTemplatePopoverOpen(false);
    },
    [commitDocUpdate, screenToCanvas]
  );

  const handleDuplicateActiveCanvas = () => {
    if (!doc) return;
    const now = Date.now();
    const copy: CreativeCanvasDoc = {
      ...doc,
      id: `ccanvas_${now}_${Math.random().toString(36).slice(2, 6)}`,
      title: `${doc.title} (${t.services.copySuffix})`,
      isArchived: false,
      archivedAt: undefined,
      elements: doc.elements.map((el) => ({ ...el })),
      strokes: doc.strokes.map((st) => ({ ...st, points: [...st.points] })),
      connections: doc.connections.map((cn) => ({ ...cn })),
      createdAt: now,
      updatedAt: now,
      origin: 'user',
    };
    setCanvasFilter('active');
    onCreateCanvas(copy);
    onSelectCanvas(copy.id);
  };

  const handleToggleArchiveActiveCanvas = () => {
    if (!doc) return;
    const nextArchived = !doc.isArchived;
    const updated: CreativeCanvasDoc = {
      ...doc,
      isArchived: nextArchived,
      archivedAt: nextArchived ? Date.now() : undefined,
      updatedAt: Date.now(),
    };
    setDoc(updated);
    void persistImmediately(updated);
    if (nextArchived) {
      const nextActive = canvases.find((cv) => cv.id !== doc.id && !cv.isArchived);
      if (nextActive) {
        onSelectCanvas(nextActive.id);
      } else {
        setCanvasFilter('archived');
      }
    } else {
      setCanvasFilter('active');
    }
  };

  // Group expansion across BOTH elements and strokes
  const expandGroupSelection = useCallback(
    (
      elIds: string[],
      stIds: string[],
      elements: CreativeCanvasElement[],
      strokes: CreativeCanvasStroke[]
    ) => {
      const outEl = new Set(elIds);
      const outSt = new Set(stIds);
      const groupIds = new Set<string>();

      elements.forEach((el) => {
        if (outEl.has(el.id) && el.groupId) groupIds.add(el.groupId);
      });
      strokes.forEach((st) => {
        if (outSt.has(st.id) && st.groupId) groupIds.add(st.groupId);
      });

      if (groupIds.size > 0) {
        elements.forEach((el) => {
          if (el.groupId && groupIds.has(el.groupId)) outEl.add(el.id);
        });
        strokes.forEach((st) => {
          if (st.groupId && groupIds.has(st.groupId)) outSt.add(st.id);
        });
      }
      return {
        elements: Array.from(outEl),
        strokes: Array.from(outSt),
      };
    },
    []
  );

  const handleSelectAll = useCallback(() => {
    const current = docRef.current;
    if (!current) return;
    setSelectedElementIds(current.elements.map((el) => el.id));
    setSelectedStrokeIds(current.strokes.map((st) => st.id));
    setSelectedConnectionIds(current.connections.map((cn) => cn.id));
    setTool('select');
  }, []);

  const handleDeleteSelected = useCallback(() => {
    if (
      selectedElementIds.length === 0 &&
      selectedStrokeIds.length === 0 &&
      selectedConnectionIds.length === 0
    ) {
      return;
    }
    commitDocUpdate((prev) => ({
      ...prev,
      elements: prev.elements.filter(
        (el) => !selectedElementIds.includes(el.id) || Boolean(el.locked)
      ),
      strokes: prev.strokes.filter(
        (st) => !selectedStrokeIds.includes(st.id) || Boolean(st.locked)
      ),
      connections: prev.connections.filter(
        (cn) => !selectedConnectionIds.includes(cn.id) || Boolean(cn.locked)
      ),
    }));
    setSelectedElementIds((prev) =>
      prev.filter((id) =>
        Boolean(docRef.current?.elements.find((e) => e.id === id)?.locked)
      )
    );
    setSelectedStrokeIds((prev) =>
      prev.filter((id) =>
        Boolean(docRef.current?.strokes.find((s) => s.id === id)?.locked)
      )
    );
    setSelectedConnectionIds([]);
  }, [selectedElementIds, selectedStrokeIds, selectedConnectionIds, commitDocUpdate]);

  const handleCopySelected = useCallback(() => {
    if (!doc) return;
    if (selectedElementIds.length === 0 && selectedStrokeIds.length === 0) return;
    setClipboardData({
      elements: doc.elements
        .filter((el) => selectedElementIds.includes(el.id))
        .map((el) => ({ ...el })),
      strokes: doc.strokes
        .filter((st) => selectedStrokeIds.includes(st.id))
        .map((st) => ({ ...st, points: st.points.map((p) => ({ ...p })) })),
    });
  }, [doc, selectedElementIds, selectedStrokeIds]);

  const handlePasteSelection = useCallback(
    (source?: {
      elements: CreativeCanvasElement[];
      strokes: CreativeCanvasStroke[];
    }) => {
      const payload = source ?? clipboardData;
      if (!doc || (payload.elements.length === 0 && payload.strokes.length === 0)) {
        return;
      }
      const now = Date.now();
      let nextZ = getNextZIndex(doc);
      const groupMap = new Map<string, string>();
      const mapGroup = (gid?: string) => {
        if (!gid) return undefined;
        let next = groupMap.get(gid);
        if (!next) {
          next = `grp_${now}_${Math.random().toString(36).slice(2, 5)}`;
          groupMap.set(gid, next);
        }
        return next;
      };

      const newElIds: string[] = [];
      const clonedEls = payload.elements.map((el, i) => {
        const id = `cc_el_${now}_${i}_${Math.random().toString(36).slice(2, 5)}`;
        newElIds.push(id);
        return {
          ...el,
          id,
          locked: false,
          groupId: mapGroup(el.groupId),
          x: el.x + 28,
          y: el.y + 28,
          zIndex: nextZ++,
          createdAt: now,
          updatedAt: now,
        };
      });

      const newStIds: string[] = [];
      const clonedSts = payload.strokes.map((st, i) => {
        const id = `st_${now}_${i}_${Math.random().toString(36).slice(2, 5)}`;
        newStIds.push(id);
        return {
          ...st,
          id,
          locked: false,
          groupId: mapGroup(st.groupId),
          points: st.points.map((p) => ({ ...p, x: p.x + 28, y: p.y + 28 })),
          zIndex: nextZ++,
        };
      });

      commitDocUpdate((prev) => ({
        ...prev,
        elements: [...prev.elements, ...clonedEls],
        strokes: [...prev.strokes, ...clonedSts],
      }));
      setSelectedElementIds(newElIds);
      setSelectedStrokeIds(newStIds);
      setSelectedConnectionIds([]);
    },
    [clipboardData, doc, commitDocUpdate]
  );

  const handleGroupSelected = useCallback(
    (group: boolean) => {
      const total = selectedElementIds.length + selectedStrokeIds.length;
      if (total < (group ? 2 : 1)) return;
      const newGroupId = group
        ? `grp_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`
        : undefined;
      commitDocUpdate((prev) => ({
        ...prev,
        elements: prev.elements.map((el) =>
          selectedElementIds.includes(el.id) ? { ...el, groupId: newGroupId } : el
        ),
        strokes: prev.strokes.map((st) =>
          selectedStrokeIds.includes(st.id) ? { ...st, groupId: newGroupId } : st
        ),
      }));
    },
    [selectedElementIds, selectedStrokeIds, commitDocUpdate]
  );

  const handleToggleLockSelected = useCallback(
    (lock: boolean) => {
      if (
        selectedElementIds.length === 0 &&
        selectedStrokeIds.length === 0 &&
        selectedConnectionIds.length === 0
      ) {
        return;
      }
      commitDocUpdate((prev) => ({
        ...prev,
        elements: prev.elements.map((el) =>
          selectedElementIds.includes(el.id)
            ? { ...el, locked: lock, updatedAt: Date.now() }
            : el
        ),
        strokes: prev.strokes.map((st) =>
          selectedStrokeIds.includes(st.id) ? { ...st, locked: lock } : st
        ),
        connections: prev.connections.map((cn) =>
          selectedConnectionIds.includes(cn.id) ? { ...cn, locked: lock } : cn
        ),
      }));
    },
    [selectedElementIds, selectedStrokeIds, selectedConnectionIds, commitDocUpdate]
  );

  const handleUnlockElement = useCallback(
    (elementId: string) => {
      commitDocUpdate((prev) => ({
        ...prev,
        elements: prev.elements.map((el) =>
          el.id === elementId ? { ...el, locked: false, updatedAt: Date.now() } : el
        ),
      }));
    },
    [commitDocUpdate]
  );

  // Unified Layer Ordering across Elements, Strokes, and Connections
  const handleReorderLayer = useCallback(
    (
      mode: 'forward' | 'backward' | 'front' | 'back',
      explicitTarget?: { type: 'el' | 'st'; id: string }
    ) => {
      const targetEls = explicitTarget
        ? explicitTarget.type === 'el'
          ? [explicitTarget.id]
          : []
        : selectedElementIds;
      const targetSts = explicitTarget
        ? explicitTarget.type === 'st'
          ? [explicitTarget.id]
          : []
        : selectedStrokeIds;
      const targetCns = explicitTarget ? [] : selectedConnectionIds;

      if (targetEls.length + targetSts.length + targetCns.length === 0) return;

      commitDocUpdate((prev) => {
        type LayerNode =
          | { kind: 'el'; id: string; zIndex: number; sel: boolean }
          | { kind: 'st'; id: string; zIndex: number; sel: boolean }
          | { kind: 'cn'; id: string; zIndex: number; sel: boolean };

        const all: LayerNode[] = [
          ...prev.elements.map((e) => ({
            kind: 'el' as const,
            id: e.id,
            zIndex: e.zIndex,
            sel: targetEls.includes(e.id),
          })),
          ...prev.strokes.map((s) => ({
            kind: 'st' as const,
            id: s.id,
            zIndex: s.zIndex,
            sel: targetSts.includes(s.id),
          })),
          ...prev.connections.map((cn) => ({
            kind: 'cn' as const,
            id: cn.id,
            zIndex: cn.zIndex,
            sel: targetCns.includes(cn.id),
          })),
        ].sort((a, b) => a.zIndex - b.zIndex);

        let nextOrder: LayerNode[] = [];
        if (mode === 'front') {
          nextOrder = [...all.filter((n) => !n.sel), ...all.filter((n) => n.sel)];
        } else if (mode === 'back') {
          nextOrder = [...all.filter((n) => n.sel), ...all.filter((n) => !n.sel)];
        } else if (mode === 'forward') {
          nextOrder = [...all];
          for (let i = nextOrder.length - 2; i >= 0; i--) {
            if (nextOrder[i].sel && !nextOrder[i + 1].sel) {
              [nextOrder[i], nextOrder[i + 1]] = [nextOrder[i + 1], nextOrder[i]];
            }
          }
        } else {
          nextOrder = [...all];
          for (let i = 1; i < nextOrder.length; i++) {
            if (nextOrder[i].sel && !nextOrder[i - 1].sel) {
              [nextOrder[i], nextOrder[i - 1]] = [nextOrder[i - 1], nextOrder[i]];
            }
          }
        }

        const zMap = new Map<string, number>();
        nextOrder.forEach((n, idx) => zMap.set(`${n.kind}:${n.id}`, idx + 1));

        return {
          ...prev,
          elements: prev.elements.map((el) => ({
            ...el,
            zIndex: zMap.get(`el:${el.id}`) ?? el.zIndex,
          })),
          strokes: prev.strokes.map((st) => ({
            ...st,
            zIndex: zMap.get(`st:${st.id}`) ?? st.zIndex,
          })),
          connections: prev.connections.map((cn) => ({
            ...cn,
            zIndex: zMap.get(`cn:${cn.id}`) ?? cn.zIndex,
          })),
        };
      });
    },
    [selectedElementIds, selectedStrokeIds, selectedConnectionIds, commitDocUpdate]
  );

  const handleAlignSelected = (axis: 'left' | 'centerH' | 'top' | 'centerV') => {
    if (!doc || selectedElementIds.length < 2) return;
    const targets = doc.elements.filter(
      (el) => selectedElementIds.includes(el.id) && !el.locked
    );
    if (targets.length < 2) return;
    const minX = Math.min(...targets.map((e) => e.x));
    const maxX = Math.max(...targets.map((e) => e.x + e.width));
    const midX = (minX + maxX) / 2;
    const minY = Math.min(...targets.map((e) => e.y));
    const maxY = Math.max(...targets.map((e) => e.y + e.height));
    const midY = (minY + maxY) / 2;

    commitDocUpdate((prev) => ({
      ...prev,
      elements: prev.elements.map((el) => {
        if (!selectedElementIds.includes(el.id) || el.locked) return el;
        if (axis === 'left') return { ...el, x: minX };
        if (axis === 'centerH') return { ...el, x: Math.round(midX - el.width / 2) };
        if (axis === 'top') return { ...el, y: minY };
        return { ...el, y: Math.round(midY - el.height / 2) };
      }),
    }));
  };

  // Style update for selected unlocked elements, strokes & connections
  const applyStyleToSelection = useCallback(
    (patch: Partial<CreativeCanvasElement>) => {
      if (
        selectedElementIds.length === 0 &&
        selectedStrokeIds.length === 0 &&
        selectedConnectionIds.length === 0
      ) {
        return;
      }
      commitDocUpdate((prev) => ({
        ...prev,
        elements: prev.elements.map((el) =>
          selectedElementIds.includes(el.id) && !el.locked
            ? { ...el, ...patch, updatedAt: Date.now() }
            : el
        ),
        strokes:
          patch.borderColor || patch.strokeWidth || patch.opacity !== undefined
            ? prev.strokes.map((st) =>
                selectedStrokeIds.includes(st.id) && !st.locked
                  ? {
                      ...st,
                      color: patch.borderColor ?? st.color,
                      width: patch.strokeWidth ?? st.width,
                      opacity: patch.opacity ?? st.opacity,
                    }
                  : st
              )
            : prev.strokes,
        connections:
          patch.borderColor || patch.strokeWidth
            ? prev.connections.map((cn) =>
                selectedConnectionIds.includes(cn.id) && !cn.locked
                  ? {
                      ...cn,
                      color: patch.borderColor ?? cn.color,
                      strokeWidth: patch.strokeWidth ?? cn.strokeWidth,
                    }
                  : cn
              )
            : prev.connections,
      }));
    },
    [selectedElementIds, selectedStrokeIds, selectedConnectionIds, commitDocUpdate]
  );

  // Image replacement (preserves x, y, width, height, rotation, zIndex, groupId, locked)
  const handleReplaceImageFile = async (file: File) => {
    if (!replaceTargetId) return;
    commitDocUpdate((prev) => ({
      ...prev,
      elements: prev.elements.map((el) =>
        el.id === replaceTargetId && !el.locked
          ? {
              ...el,
              blob: file,
              fileName: file.name,
              title: file.name,
              mimeType: file.type || 'image/png',
              fileSize: file.size,
              crop: undefined,
              updatedAt: Date.now(),
            }
          : el
      ),
    }));
    setReplaceTargetId(null);
  };

  // Palette extraction from selected image element
  const selectedImageForExtract = useMemo(() => {
    if (!doc) return null;
    for (const id of selectedElementIds) {
      const el = doc.elements.find((e) => e.id === id);
      if (!el) continue;
      if (el.kind === 'image' && (el.blob || el.url)) return el;
      if (el.kind === 'linked_material') {
        const messy = el.linkedCanvasItemId
          ? messyById.get(el.linkedCanvasItemId)
          : undefined;
        const blob = el.blob ?? messy?.blob;
        const mime = el.mimeType ?? messy?.mimeType ?? blob?.type ?? '';
        if (blob && mime.startsWith('image/')) {
          return { ...el, blob };
        }
      }
    }
    return null;
  }, [doc, selectedElementIds, messyById]);

  const handleExtractPaletteFromSelectedImage = async () => {
    if (!selectedImageForExtract) return;
    setExtractingPalette(true);
    try {
      const cols = await extractDominantColorsFromBlob(
        selectedImageForExtract.blob,
        selectedImageForExtract.url,
        6
      );
      setExtractedColors(cols);
    } finally {
      setExtractingPalette(false);
    }
  };

  const applyColorChoice = (
    hex: string,
    mode: 'stroke' | 'fill' | 'text' = paletteTarget
  ) => {
    if (mode === 'stroke') {
      updateStrokeColor(hex);
      applyStyleToSelection({ borderColor: hex });
    } else if (mode === 'text') {
      setTextColorPref(hex);
      applyStyleToSelection({ textColor: hex });
    } else {
      setFillColor(hex);
      applyStyleToSelection({ backgroundColor: hex });
    }
  };

  // File Upload & Messy Space Insertion
  const insertUploadedFiles = useCallback(
    async (
      fileList: FileList | File[],
      kindHint?: 'image' | 'file',
      dropPos?: { x: number; y: number }
    ) => {
      if (!docRef.current) return;
      const files = Array.from(fileList);
      if (files.length === 0) return;

      const stage = stageRef.current;
      const fallbackCenter = stage
        ? screenToCanvas(
            stage.getBoundingClientRect().left + stage.clientWidth * 0.4,
            stage.getBoundingClientRect().top + stage.clientHeight * 0.35
          )
        : { x: 200, y: 180 };
      const base = dropPos ?? fallbackCenter;

      let nextZ = getNextZIndex(docRef.current);
      const added: CreativeCanvasElement[] = [];
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const isImg =
          kindHint === 'image' ||
          (kindHint !== 'file' && file.type.startsWith('image/'));
        let textPreview: string | undefined;
        if (
          !isImg &&
          (file.type.startsWith('text/') || /\.(txt|md|json|csv)$/i.test(file.name))
        ) {
          try {
            textPreview = (await file.text()).slice(0, 600);
          } catch {
            textPreview = undefined;
          }
        }
        const now = Date.now() + i;
        added.push({
          id: `cc_file_${now}_${Math.random().toString(36).slice(2, 6)}`,
          kind: isImg ? 'image' : 'file',
          x: Math.round(base.x + i * 28),
          y: Math.round(base.y + i * 28),
          width: isImg ? 280 : 250,
          height: isImg ? 220 : 140,
          rotation: 0,
          zIndex: nextZ++,
          title: file.name,
          fileName: file.name,
          mimeType: file.type || (isImg ? 'image/png' : 'application/octet-stream'),
          fileSize: file.size,
          blob: file,
          textPreview,
          createdAt: now,
          updatedAt: now,
        });
      }

      commitDocUpdate((prev) => ({
        ...prev,
        elements: [...prev.elements, ...added],
      }));
      setSelectedElementIds(added.map((a) => a.id));
      setSelectedStrokeIds([]);
      setTool('select');
    },
    [commitDocUpdate, screenToCanvas]
  );

  const insertMessySpaceItems = useCallback(
    (items: CanvasItem[], mode: 'linked' | 'copy', dropPos?: { x: number; y: number }) => {
      if (!docRef.current || items.length === 0) return;
      const stage = stageRef.current;
      const base =
        dropPos ??
        (stage
          ? screenToCanvas(
              stage.getBoundingClientRect().left + stage.clientWidth * 0.35,
              stage.getBoundingClientRect().top + stage.clientHeight * 0.3
            )
          : { x: 180, y: 160 });

      let nextZ = getNextZIndex(docRef.current);
      const now = Date.now();
      const created: CreativeCanvasElement[] = items.map((item, idx) => {
        if (mode === 'linked') {
          return {
            id: `cc_link_${now}_${idx}_${Math.random().toString(36).slice(2, 5)}`,
            kind: 'linked_material',
            linkedCanvasItemId: item.id,
            x: Math.round(base.x + idx * 32),
            y: Math.round(base.y + idx * 32),
            width: Math.max(220, Math.min(340, item.width)),
            height: Math.max(150, Math.min(260, item.height)),
            rotation: 0,
            zIndex: nextZ++,
            title: item.title || item.fileName,
            text: item.content || item.url || item.textPreview,
            fileName: item.fileName,
            mimeType: item.mimeType,
            fileSize: item.fileSize,
            blob: item.blob,
            textPreview: item.textPreview,
            borderColor: '#2F5E4E',
            createdAt: now,
            updatedAt: now,
          };
        }

        if (item.type === 'image') {
          return {
            id: `cc_copy_${now}_${idx}`,
            kind: 'image',
            x: Math.round(base.x + idx * 32),
            y: Math.round(base.y + idx * 32),
            width: item.width,
            height: item.height,
            rotation: 0,
            zIndex: nextZ++,
            title: item.title,
            fileName: item.fileName,
            mimeType: item.mimeType,
            fileSize: item.fileSize,
            blob: item.blob,
            createdAt: now,
            updatedAt: now,
          };
        }

        return {
          id: `cc_copy_${now}_${idx}`,
          kind: 'sticky_note',
          x: Math.round(base.x + idx * 32),
          y: Math.round(base.y + idx * 32),
          width: 240,
          height: 175,
          rotation: 0,
          zIndex: nextZ++,
          backgroundColor: item.tone === 'sage' ? '#E9F2EC' : '#FAF0CA',
          text: [item.title, item.content || item.url || item.textPreview]
            .filter(Boolean)
            .join('\n\n'),
          fontSize: 14,
          textAlign: 'left',
          createdAt: now,
          updatedAt: now,
        };
      });

      commitDocUpdate((prev) => ({
        ...prev,
        elements: [...prev.elements, ...created],
      }));
      setSelectedElementIds(created.map((cEl) => cEl.id));
      setSelectedStrokeIds([]);
      setTool('select');
    },
    [commitDocUpdate, screenToCanvas]
  );

  const handleDetachLinkedToCopy = useCallback(
    (elementId: string) => {
      commitDocUpdate((prev) => ({
        ...prev,
        elements: prev.elements.map((el) => {
          if (el.id !== elementId || el.locked) return el;
          const src = el.linkedCanvasItemId
            ? messyById.get(el.linkedCanvasItemId)
            : undefined;
          if (src?.type === 'image' || el.mimeType?.startsWith('image/')) {
            return {
              ...el,
              kind: 'image',
              linkedCanvasItemId: undefined,
              blob: el.blob ?? src?.blob,
              title: src?.title ?? el.title,
              updatedAt: Date.now(),
            };
          }
          return {
            ...el,
            kind: 'sticky_note',
            linkedCanvasItemId: undefined,
            backgroundColor: '#FAF0CA',
            text:
              [src?.title ?? el.title, src?.content ?? src?.textPreview ?? el.text]
                .filter(Boolean)
                .join('\n\n') || '',
            fontSize: 14,
            updatedAt: Date.now(),
          };
        }),
      }));
    },
    [commitDocUpdate, messyById]
  );

  // Keyboard shortcuts + Clipboard Paste
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT' ||
        target?.isContentEditable;
      if (isTyping) return;

      if (e.code === 'Space') {
        setSpacePressed(true);
      }

      if (e.key === 'Escape') {
        setContextMenu(null);
        setLayersPopoverOpen(false);
        setTemplatePopoverOpen(false);
        setPresetPopoverOpen(false);
        setPalettePopoverOpen(false);
        setBgPopoverOpen(false);
        setShapePickerOpen(false);
      }

      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        handleSelectAll();
        return;
      }
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
        return;
      }
      if (mod && e.key.toLowerCase() === 'c') {
        e.preventDefault();
        handleCopySelected();
        return;
      }
      if (mod && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        if (
          docRef.current &&
          (selectedElementIds.length > 0 || selectedStrokeIds.length > 0)
        ) {
          handlePasteSelection({
            elements: docRef.current.elements.filter((el) =>
              selectedElementIds.includes(el.id)
            ),
            strokes: docRef.current.strokes.filter((st) =>
              selectedStrokeIds.includes(st.id)
            ),
          });
        }
        return;
      }
      if (mod && e.key.toLowerCase() === 'v') {
        if (
          clipboardData.elements.length > 0 ||
          clipboardData.strokes.length > 0
        ) {
          e.preventDefault();
          handlePasteSelection();
        }
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (
          selectedElementIds.length > 0 ||
          selectedStrokeIds.length > 0 ||
          selectedConnectionIds.length > 0
        ) {
          e.preventDefault();
          handleDeleteSelected();
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpacePressed(false);
    };

    const onPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.isContentEditable
      ) {
        return;
      }
      if (!e.clipboardData) return;

      const files = e.clipboardData.files;
      if (files && files.length > 0) {
        e.preventDefault();
        void insertUploadedFiles(files);
        return;
      }
      const text = e.clipboardData.getData('text/plain');
      if (text?.trim() && docRef.current) {
        e.preventDefault();
        const now = Date.now();
        const stage = stageRef.current;
        const pos = stage
          ? screenToCanvas(
              stage.getBoundingClientRect().left + stage.clientWidth * 0.4,
              stage.getBoundingClientRect().top + stage.clientHeight * 0.35
            )
          : { x: 200, y: 180 };
        const el: CreativeCanvasElement = {
          id: `cc_txt_${now}`,
          kind: 'sticky_note',
          x: Math.round(pos.x),
          y: Math.round(pos.y),
          width: 240,
          height: 170,
          rotation: 0,
          zIndex: getNextZIndex(docRef.current),
          backgroundColor: '#FAF0CA',
          text: text.trim(),
          fontSize: 14,
          textAlign: 'left',
          createdAt: now,
          updatedAt: now,
        };
        commitDocUpdate((prev) => ({ ...prev, elements: [...prev.elements, el] }));
        setSelectedElementIds([el.id]);
        setSelectedStrokeIds([]);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('paste', onPaste);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('paste', onPaste);
    };
  }, [
    handleSelectAll,
    handleUndo,
    handleRedo,
    handleCopySelected,
    handlePasteSelection,
    handleDeleteSelected,
    selectedElementIds,
    selectedStrokeIds,
    selectedConnectionIds,
    clipboardData,
    insertUploadedFiles,
    screenToCanvas,
    commitDocUpdate,
  ]);

  const openClampedContextMenu = useCallback(
    (
      clientX: number,
      clientY: number,
      targetType: 'element' | 'stroke' | 'canvas',
      targetId?: string
    ) => {
      const vw = typeof window !== 'undefined' ? window.innerWidth : 1024;
      const vh = typeof window !== 'undefined' ? window.innerHeight : 768;
      setContextMenu({
        x: Math.max(8, Math.min(vw - 216, clientX)),
        y: Math.max(8, Math.min(vh - 320, clientY)),
        targetType,
        targetId,
      });
    },
    []
  );

  // Unified Move handler for Elements & Strokes (respects locked & groupId, supports touch long-press menu)
  const startSelectionDrag = useCallback(
    (
      e: React.PointerEvent,
      nextEls: string[],
      nextSts: string[],
      longPressTarget: { type: 'element' | 'stroke'; id: string },
      allowTouchDrag: boolean = true
    ) => {
      const current = docRef.current;
      if (!current) return;

      const isTouch = e.pointerType === 'touch';
      const dragThresholdPx = isTouch ? 8 : 2;
      const startPt = screenToCanvas(e.clientX, e.clientY);
      const startClient = { x: e.clientX, y: e.clientY };

      const initialElPos = new Map(
        current.elements
          .filter((el) => nextEls.includes(el.id) && !el.locked)
          .map((el) => [el.id, { x: el.x, y: el.y }])
      );
      const initialStPts = new Map(
        current.strokes
          .filter((st) => nextSts.includes(st.id) && !st.locked)
          .map((st) => [st.id, st.points.map((p) => ({ ...p }))])
      );

      if (longPressTimerRef.current) {
        window.clearTimeout(longPressTimerRef.current);
      }
      if (e.pointerType !== 'mouse') {
        longPressTimerRef.current = window.setTimeout(() => {
          openClampedContextMenu(
            startClient.x,
            startClient.y,
            longPressTarget.type,
            longPressTarget.id
          );
          longPressTimerRef.current = null;
        }, 480);
      }

      let moved = false;
      const onMove = (me: PointerEvent) => {
        const clientDist = Math.hypot(
          me.clientX - startClient.x,
          me.clientY - startClient.y
        );
        if (clientDist > 8 && longPressTimerRef.current) {
          window.clearTimeout(longPressTimerRef.current);
          longPressTimerRef.current = null;
        }

        // Prevent accidental dragging of an unselected object on first touch tap
        if (isTouch && !allowTouchDrag) return;
        if (initialElPos.size === 0 && initialStPts.size === 0) return;

        const curPt = screenToCanvas(me.clientX, me.clientY);
        const dx = curPt.x - startPt.x;
        const dy = curPt.y - startPt.y;
        if (!moved && clientDist > dragThresholdPx) {
          moved = true;
          if (docRef.current) pushHistory(docRef.current);
        }
        if (!moved) return;

        setDoc((prev) => {
          if (!prev) return prev;
          const next: CreativeCanvasDoc = {
            ...prev,
            elements: prev.elements.map((el) => {
              const init = initialElPos.get(el.id);
              if (!init) return el;
              return {
                ...el,
                x: Math.round(init.x + dx),
                y: Math.round(init.y + dy),
              };
            }),
            strokes: prev.strokes.map((st) => {
              const initPts = initialStPts.get(st.id);
              if (!initPts) return st;
              return {
                ...st,
                points: initPts.map((p) => ({
                  ...p,
                  x: Number((p.x + dx).toFixed(1)),
                  y: Number((p.y + dy).toFixed(1)),
                })),
              };
            }),
            updatedAt: Date.now(),
          };
          schedulePersist(next);
          return next;
        });
      };

      const onUp = () => {
        if (longPressTimerRef.current) {
          window.clearTimeout(longPressTimerRef.current);
          longPressTimerRef.current = null;
        }
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    },
    [screenToCanvas, pushHistory, schedulePersist, openClampedContextMenu]
  );

  const handleElementPointerDownMove = useCallback(
    (e: React.PointerEvent, elementId: string) => {
      if (e.button === 2) return;
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      e.stopPropagation();
      setContextMenu(null);
      const current = docRef.current;
      if (!current) return;

      let nextEls: string[];
      let nextSts: string[];
      if (e.shiftKey) {
        if (selectedElementIds.includes(elementId)) {
          nextEls = selectedElementIds.filter((id) => id !== elementId);
          nextSts = selectedStrokeIds;
        } else {
          const exp = expandGroupSelection(
            [...selectedElementIds, elementId],
            selectedStrokeIds,
            current.elements,
            current.strokes
          );
          nextEls = exp.elements;
          nextSts = exp.strokes;
        }
      } else if (selectedElementIds.includes(elementId)) {
        nextEls = selectedElementIds;
        nextSts = selectedStrokeIds;
      } else {
        const exp = expandGroupSelection(
          [elementId],
          [],
          current.elements,
          current.strokes
        );
        nextEls = exp.elements;
        nextSts = exp.strokes;
      }

      const wasAlreadySelected = selectedElementIds.includes(elementId);
      setSelectedElementIds(nextEls);
      setSelectedStrokeIds(nextSts);
      setSelectedConnectionIds([]);

      startSelectionDrag(
        e,
        nextEls,
        nextSts,
        { type: 'element', id: elementId },
        wasAlreadySelected
      );
    },
    [
      selectedElementIds,
      selectedStrokeIds,
      expandGroupSelection,
      startSelectionDrag,
    ]
  );

  const handleStrokePointerDownMove = useCallback(
    (e: React.PointerEvent, strokeId: string) => {
      if (tool !== 'select') return;
      if (e.button === 2) return;
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      e.stopPropagation();
      setContextMenu(null);
      const current = docRef.current;
      if (!current) return;

      let nextEls: string[];
      let nextSts: string[];
      if (e.shiftKey) {
        if (selectedStrokeIds.includes(strokeId)) {
          nextEls = selectedElementIds;
          nextSts = selectedStrokeIds.filter((id) => id !== strokeId);
        } else {
          const exp = expandGroupSelection(
            selectedElementIds,
            [...selectedStrokeIds, strokeId],
            current.elements,
            current.strokes
          );
          nextEls = exp.elements;
          nextSts = exp.strokes;
        }
      } else if (selectedStrokeIds.includes(strokeId)) {
        nextEls = selectedElementIds;
        nextSts = selectedStrokeIds;
      } else {
        const exp = expandGroupSelection(
          [],
          [strokeId],
          current.elements,
          current.strokes
        );
        nextEls = exp.elements;
        nextSts = exp.strokes;
      }

      setSelectedElementIds(nextEls);
      setSelectedStrokeIds(nextSts);
      setSelectedConnectionIds([]);

      startSelectionDrag(e, nextEls, nextSts, { type: 'stroke', id: strokeId });
    },
    [
      tool,
      selectedElementIds,
      selectedStrokeIds,
      expandGroupSelection,
      startSelectionDrag,
    ]
  );

  const handleElementPointerDownResize = useCallback(
    (
      e: React.PointerEvent,
      elementId: string,
      handle: 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w'
    ) => {
      const current = docRef.current;
      const target = current?.elements.find((el) => el.id === elementId);
      if (!current || !target || target.locked) return;

      pushHistory(current);
      const startPt = screenToCanvas(e.clientX, e.clientY);
      const orig = { x: target.x, y: target.y, width: target.width, height: target.height };

      const onMove = (me: PointerEvent) => {
        const curPt = screenToCanvas(me.clientX, me.clientY);
        const dx = curPt.x - startPt.x;
        const dy = curPt.y - startPt.y;

        let nx = orig.x;
        let ny = orig.y;
        let nw = orig.width;
        let nh = orig.height;

        if (handle.includes('e')) nw = Math.max(48, orig.width + dx);
        if (handle.includes('s')) nh = Math.max(40, orig.height + dy);
        if (handle.includes('w')) {
          const candidateW = Math.max(48, orig.width - dx);
          nx = orig.x + (orig.width - candidateW);
          nw = candidateW;
        }
        if (handle.includes('n')) {
          const candidateH = Math.max(40, orig.height - dy);
          ny = orig.y + (orig.height - candidateH);
          nh = candidateH;
        }

        setDoc((prev) => {
          if (!prev) return prev;
          const next = {
            ...prev,
            elements: prev.elements.map((el) =>
              el.id === elementId
                ? {
                    ...el,
                    x: Math.round(nx),
                    y: Math.round(ny),
                    width: Math.round(nw),
                    height: Math.round(nh),
                    updatedAt: Date.now(),
                  }
                : el
            ),
            updatedAt: Date.now(),
          };
          schedulePersist(next);
          return next;
        });
      };

      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    },
    [pushHistory, screenToCanvas, schedulePersist]
  );

  const handleElementPointerDownRotate = useCallback(
    (e: React.PointerEvent, elementId: string) => {
      const current = docRef.current;
      const target = current?.elements.find((el) => el.id === elementId);
      if (!current || !target || target.locked) return;

      pushHistory(current);
      const center = {
        x: target.x + target.width / 2,
        y: target.y + target.height / 2,
      };

      const onMove = (me: PointerEvent) => {
        const curPt = screenToCanvas(me.clientX, me.clientY);
        const angleRad = Math.atan2(curPt.y - center.y, curPt.x - center.x);
        const angleDeg = Math.round((angleRad * 180) / Math.PI + 90);
        setDoc((prev) => {
          if (!prev) return prev;
          const next = {
            ...prev,
            elements: prev.elements.map((el) =>
              el.id === elementId
                ? { ...el, rotation: angleDeg, updatedAt: Date.now() }
                : el
            ),
            updatedAt: Date.now(),
          };
          schedulePersist(next);
          return next;
        });
      };

      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    },
    [pushHistory, screenToCanvas, schedulePersist]
  );

  // Canvas Stage Pointer Down
  const handleStagePointerDown = (e: React.PointerEvent) => {
    const current = docRef.current;
    const stage = stageRef.current;
    if (!current || !stage) return;

    setContextMenu(null);
    setLayersPopoverOpen(false);
    setTemplatePopoverOpen(false);
    setPalettePopoverOpen(false);
    setBgPopoverOpen(false);
    setShapePickerOpen(false);

    if (e.button === 2) return;

    // Two-finger pinch-to-zoom & pan tracking on touch screens
    if (e.pointerType === 'touch') {
      activeTouchesRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activeTouchesRef.current.size === 2) {
        const pts = Array.from(activeTouchesRef.current.values());
        pinchSnapshotRef.current = {
          dist: Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y),
          cx: (pts[0].x + pts[1].x) / 2,
          cy: (pts[0].y + pts[1].y) / 2,
        };
        activeStrokePtsRef.current = [];
        return;
      }
    }

    const isPanGesture = tool === 'pan' || spacePressed || e.button === 1;
    if (isPanGesture) {
      let lastX = e.clientX;
      let lastY = e.clientY;
      const onMove = (me: PointerEvent) => {
        const dx = me.clientX - lastX;
        const dy = me.clientY - lastY;
        lastX = me.clientX;
        lastY = me.clientY;
        setDoc((prev) => {
          if (!prev) return prev;
          const next = {
            ...prev,
            viewport: {
              ...prev.viewport,
              x: prev.viewport.x + dx,
              y: prev.viewport.y + dy,
            },
          };
          schedulePersist(next);
          return next;
        });
      };
      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      return;
    }

    const worldStart = screenToCanvas(e.clientX, e.clientY);

    // 1. Freehand Drawing Tools (Pen / Pencil / Highlighter) with opacity + optional stylus pressure
    if (tool === 'pen' || tool === 'pencil' || tool === 'highlighter') {
      const inkCanvas = liveInkCanvasRef.current;
      const rect = stage.getBoundingClientRect();
      if (inkCanvas) {
        inkCanvas.width = rect.width;
        inkCanvas.height = rect.height;
      }
      const pressure = e.pointerType === 'pen' && e.pressure > 0 ? e.pressure : 0.5;
      activeStrokePtsRef.current = [{ x: worldStart.x, y: worldStart.y, pressure }];
      const activeAlpha = Math.max(0.1, Math.min(1, drawOpacity));

      const drawLiveInk = () => {
        const ctx = inkCanvas?.getContext('2d');
        const cDoc = docRef.current;
        if (!ctx || !inkCanvas || !cDoc) return;
        ctx.clearRect(0, 0, inkCanvas.width, inkCanvas.height);
        const pts = activeStrokePtsRef.current;
        if (pts.length === 0) return;

        ctx.save();
        ctx.translate(cDoc.viewport.x, cDoc.viewport.y);
        ctx.scale(cDoc.viewport.zoom, cDoc.viewport.zoom);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.strokeStyle = strokeColor;
        ctx.globalAlpha = activeAlpha;
        const baseW = tool === 'highlighter' ? strokeSize * 2.4 : strokeSize;

        if (e.pointerType === 'pen' && pts.length > 1) {
          for (let i = 1; i < pts.length; i++) {
            const p0 = pts[i - 1];
            const p1 = pts[i];
            const pr = p1.pressure ?? 0.5;
            ctx.lineWidth = baseW * (0.65 + pr * 0.7);
            ctx.beginPath();
            ctx.moveTo(p0.x, p0.y);
            ctx.lineTo(p1.x, p1.y);
            ctx.stroke();
          }
        } else {
          ctx.lineWidth = baseW;
          ctx.beginPath();
          ctx.moveTo(pts[0].x, pts[0].y);
          for (let i = 1; i < pts.length; i++) {
            ctx.lineTo(pts[i].x, pts[i].y);
          }
          ctx.stroke();
        }
        ctx.restore();
      };
      drawLiveInk();

      const onMove = (me: PointerEvent) => {
        if (activeTouchesRef.current.size >= 2) return;
        const pt = screenToCanvas(me.clientX, me.clientY);
        const prevPt = activeStrokePtsRef.current[activeStrokePtsRef.current.length - 1];
        if (!prevPt || Math.hypot(pt.x - prevPt.x, pt.y - prevPt.y) >= 1.5) {
          activeStrokePtsRef.current.push({
            x: Number(pt.x.toFixed(1)),
            y: Number(pt.y.toFixed(1)),
            pressure: me.pointerType === 'pen' && me.pressure > 0 ? me.pressure : 0.5,
          });
          drawLiveInk();
        }
      };

      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        const ctx = inkCanvas?.getContext('2d');
        if (ctx && inkCanvas) ctx.clearRect(0, 0, inkCanvas.width, inkCanvas.height);

        const pts = activeStrokePtsRef.current;
        activeStrokePtsRef.current = [];
        if (pts.length >= 1 && docRef.current) {
          // Calculate average pressure adjustment gently if drawn with stylus
          let effectiveWidth = strokeSize;
          if (e.pointerType === 'pen') {
            const avgP =
              pts.reduce((s, p) => s + (p.pressure ?? 0.5), 0) / pts.length;
            effectiveWidth = Math.max(
              1,
              Number((strokeSize * (0.7 + avgP * 0.65)).toFixed(1))
            );
          }
          const newStroke: CreativeCanvasStroke = {
            id: `st_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
            tool,
            color: strokeColor,
            width: effectiveWidth,
            opacity: activeAlpha,
            points: pts,
            zIndex: getNextZIndex(docRef.current),
          };
          commitDocUpdate((prev) => ({
            ...prev,
            strokes: [...prev.strokes, newStroke],
          }));
        }
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      return;
    }

    // 2. Eraser Tool (ignores locked strokes & locked connections)
    if (tool === 'eraser') {
      const radius = Math.max(12, strokeSize * 2.5);
      let recorded = false;
      const eraseAt = (wx: number, wy: number) => {
        setDoc((prev) => {
          if (!prev) return prev;
          const nextStrokes = prev.strokes.filter(
            (s) =>
              Boolean(s.locked) ||
              !s.points.some((p) => Math.hypot(p.x - wx, p.y - wy) <= radius)
          );
          const nextConns = prev.connections.filter((cn) => {
            if (cn.locked) return true;
            const { start, end } = resolveConnectionEndpoints(cn, prev.elements);
            return pointToSegmentDist(wx, wy, start.x, start.y, end.x, end.y) > radius;
          });
          if (
            nextStrokes.length === prev.strokes.length &&
            nextConns.length === prev.connections.length
          ) {
            return prev;
          }
          if (!recorded) {
            pushHistory(prev);
            recorded = true;
          }
          const next = {
            ...prev,
            strokes: nextStrokes,
            connections: nextConns,
            updatedAt: Date.now(),
          };
          schedulePersist(next);
          return next;
        });
      };
      eraseAt(worldStart.x, worldStart.y);

      const onMove = (me: PointerEvent) => {
        const pt = screenToCanvas(me.clientX, me.clientY);
        eraseAt(pt.x, pt.y);
      };
      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      return;
    }

    // 3. Sticky Note / Text Creation
    if (tool === 'sticky' || tool === 'text') {
      const now = Date.now();
      const stageIsDark = resolveCanvasBackgroundInfo(current).isDark;
      const newEl: CreativeCanvasElement = {
        id: `cc_el_${now}_${Math.random().toString(36).slice(2, 5)}`,
        kind: tool === 'sticky' ? 'sticky_note' : 'text_box',
        x: Math.round(worldStart.x - (tool === 'sticky' ? 105 : 100)),
        y: Math.round(worldStart.y - (tool === 'sticky' ? 75 : 30)),
        width: tool === 'sticky' ? 210 : 220,
        height: tool === 'sticky' ? 160 : 84,
        rotation: 0,
        zIndex: getNextZIndex(current),
        backgroundColor: tool === 'sticky' ? fillColor : undefined,
        textColor: tool === 'text' && stageIsDark ? '#ECEAE4' : '#1E1F1C',
        fontSize,
        textAlign,
        text: '',
        createdAt: now,
        updatedAt: now,
      };
      commitDocUpdate((prev) => ({
        ...prev,
        elements: [...prev.elements, newEl],
      }));
      setSelectedElementIds([newEl.id]);
      setSelectedStrokeIds([]);
      setTool('select');
      return;
    }

    // 4. Shape / Frame Creation
    if (tool === 'shape' || tool === 'frame') {
      const now = Date.now();
      const id = `cc_sh_${now}_${Math.random().toString(36).slice(2, 5)}`;
      const stageIsDark = resolveCanvasBackgroundInfo(current).isDark;
      const defaultSize = getDefaultShapeSize(shapeKind);
      let currentPt = worldStart;

      const onMove = (me: PointerEvent) => {
        currentPt = screenToCanvas(me.clientX, me.clientY);
        setMarquee({
          startX: worldStart.x,
          startY: worldStart.y,
          currentX: currentPt.x,
          currentY: currentPt.y,
        });
      };

      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        setMarquee(null);

        const rawW = Math.abs(currentPt.x - worldStart.x);
        const rawH = Math.abs(currentPt.y - worldStart.y);
        const isDrag = Math.max(rawW, rawH) > 20;

        let finalW: number;
        let finalH: number;
        let finalX: number;
        let finalY: number;

        if (tool === 'frame') {
          finalW = isDrag ? Math.max(120, Math.round(rawW)) : 420;
          finalH = isDrag ? Math.max(90, Math.round(rawH)) : 300;
          finalX = Math.round(
            isDrag ? Math.min(worldStart.x, currentPt.x) : worldStart.x - finalW / 2
          );
          finalY = Math.round(
            isDrag ? Math.min(worldStart.y, currentPt.y) : worldStart.y - finalH / 2
          );
        } else if (isDrag) {
          if (isSquareAspectShape(shapeKind)) {
            const side = Math.max(44, Math.round(Math.max(rawW, rawH)));
            finalW = side;
            finalH = side;
            finalX = Math.round(
              currentPt.x >= worldStart.x ? worldStart.x : worldStart.x - side
            );
            finalY = Math.round(
              currentPt.y >= worldStart.y ? worldStart.y : worldStart.y - side
            );
          } else {
            finalW = Math.max(36, Math.round(rawW));
            finalH = Math.max(24, Math.round(rawH));
            finalX = Math.round(Math.min(worldStart.x, currentPt.x));
            finalY = Math.round(Math.min(worldStart.y, currentPt.y));
          }
        } else {
          finalW = defaultSize.width;
          finalH = defaultSize.height;
          finalX = Math.round(worldStart.x - finalW / 2);
          finalY = Math.round(worldStart.y - finalH / 2);
        }

        const openOnly = isOpenStrokeShape(shapeKind);
        const newEl: CreativeCanvasElement =
          tool === 'frame'
            ? {
                id,
                kind: 'frame',
                title: c.frameTitlePlaceholder,
                x: finalX,
                y: finalY,
                width: finalW,
                height: finalH,
                rotation: 0,
                zIndex: 1,
                borderColor: strokeColor,
                backgroundColor: stageIsDark
                  ? 'rgba(255,255,255,0.04)'
                  : 'rgba(255,255,255,0.52)',
                createdAt: now,
                updatedAt: now,
              }
            : {
                id,
                kind: 'shape',
                shapeType: shapeKind,
                x: finalX,
                y: finalY,
                width: finalW,
                height: finalH,
                rotation: 0,
                zIndex: getNextZIndex(docRef.current ?? current),
                borderColor: strokeColor,
                strokeWidth: Math.max(1.5, strokeSize),
                backgroundColor: openOnly ? undefined : fillColor,
                fillOpacity: openOnly ? 1 : fillOpacity,
                shapeStyleMode: openOnly ? 'outline' : shapeStyleMode,
                text: '',
                fontSize,
                textAlign,
                createdAt: now,
                updatedAt: now,
              };

        commitDocUpdate((prev) => ({
          ...prev,
          elements: [...prev.elements, newEl],
        }));
        setSelectedElementIds([id]);
        setSelectedStrokeIds([]);
        setTool('select');
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      return;
    }

    // 5. Line / Arrow / Connector
    if (tool === 'line' || tool === 'arrow' || tool === 'connector') {
      const findElAt = (wx: number, wy: number) =>
        [...(docRef.current?.elements ?? [])]
          .sort((a, b) => b.zIndex - a.zIndex)
          .find(
            (el) =>
              el.kind !== 'frame' &&
              wx >= el.x &&
              wx <= el.x + el.width &&
              wy >= el.y &&
              wy <= el.y + el.height
          );

      const startEl = findElAt(worldStart.x, worldStart.y);
      const id = `cc_cn_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
      const initialConn: CreativeCanvasConnection = {
        id,
        kind: tool,
        fromElementId: startEl?.id,
        startPoint: { x: Math.round(worldStart.x), y: Math.round(worldStart.y) },
        endPoint: { x: Math.round(worldStart.x), y: Math.round(worldStart.y) },
        color: strokeColor,
        strokeWidth: Math.max(2, strokeSize),
        zIndex: getNextZIndex(current),
      };
      setDraftConnection(initialConn);

      let latestConn = initialConn;
      const onMove = (me: PointerEvent) => {
        const pt = screenToCanvas(me.clientX, me.clientY);
        const hoverEl = findElAt(pt.x, pt.y);
        latestConn = {
          ...initialConn,
          toElementId:
            hoverEl && hoverEl.id !== initialConn.fromElementId ? hoverEl.id : undefined,
          endPoint: { x: Math.round(pt.x), y: Math.round(pt.y) },
        };
        setDraftConnection(latestConn);
      };

      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        setDraftConnection(null);
        const dist = Math.hypot(
          latestConn.endPoint.x - latestConn.startPoint.x,
          latestConn.endPoint.y - latestConn.startPoint.y
        );
        if (dist > 14 || (latestConn.fromElementId && latestConn.toElementId)) {
          commitDocUpdate((prev) => ({
            ...prev,
            connections: [...prev.connections, latestConn],
          }));
          setSelectedConnectionIds([latestConn.id]);
          setSelectedElementIds([]);
          setSelectedStrokeIds([]);
        }
        setTool('select');
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      return;
    }

    // 6. Select Mode: Background Marquee Selection (Elements + Strokes)
    if (!e.shiftKey) {
      setSelectedElementIds([]);
      setSelectedStrokeIds([]);
      setSelectedConnectionIds([]);
    }
    let endPt = worldStart;
    setMarquee({
      startX: worldStart.x,
      startY: worldStart.y,
      currentX: worldStart.x,
      currentY: worldStart.y,
    });

    const onMove = (me: PointerEvent) => {
      endPt = screenToCanvas(me.clientX, me.clientY);
      setMarquee({
        startX: worldStart.x,
        startY: worldStart.y,
        currentX: endPt.x,
        currentY: endPt.y,
      });
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      setMarquee(null);

      const minX = Math.min(worldStart.x, endPt.x);
      const maxX = Math.max(worldStart.x, endPt.x);
      const minY = Math.min(worldStart.y, endPt.y);
      const maxY = Math.max(worldStart.y, endPt.y);

      if (maxX - minX > 8 && maxY - minY > 8 && docRef.current) {
        const hitElIds = docRef.current.elements
          .filter(
            (el) =>
              el.x < maxX &&
              el.x + el.width > minX &&
              el.y < maxY &&
              el.y + el.height > minY
          )
          .map((el) => el.id);
        const hitStIds = docRef.current.strokes
          .filter((st) =>
            st.points.some(
              (pt) => pt.x >= minX && pt.x <= maxX && pt.y >= minY && pt.y <= maxY
            )
          )
          .map((st) => st.id);
        const exp = expandGroupSelection(
          hitElIds,
          hitStIds,
          docRef.current.elements,
          docRef.current.strokes
        );
        setSelectedElementIds(exp.elements);
        setSelectedStrokeIds(exp.strokes);
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  // Multi-touch Pinch-to-Zoom & Two-Finger Pan
  const handleStagePointerMove = (e: React.PointerEvent) => {
    if (e.pointerType !== 'touch' || !activeTouchesRef.current.has(e.pointerId)) {
      return;
    }
    activeTouchesRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (activeTouchesRef.current.size === 2 && pinchSnapshotRef.current && docRef.current) {
      const pts = Array.from(activeTouchesRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const cx = (pts[0].x + pts[1].x) / 2;
      const cy = (pts[0].y + pts[1].y) / 2;

      const prevSnap = pinchSnapshotRef.current;
      const dPanX = cx - prevSnap.cx;
      const dPanY = cy - prevSnap.cy;
      const scaleFactor = prevSnap.dist > 10 ? dist / prevSnap.dist : 1;

      const stage = stageRef.current;
      if (stage) {
        const rect = stage.getBoundingClientRect();
        const oldVp = docRef.current.viewport;
        const nextZoom = Math.max(0.2, Math.min(3, oldVp.zoom * scaleFactor));
        const px = cx - rect.left;
        const py = cy - rect.top;
        const worldX = (px - (oldVp.x + dPanX)) / oldVp.zoom;
        const worldY = (py - (oldVp.y + dPanY)) / oldVp.zoom;

        updateViewport({
          zoom: nextZoom,
          x: px - worldX * nextZoom,
          y: py - worldY * nextZoom,
        });
      }

      pinchSnapshotRef.current = { dist, cx, cy };
    }
  };

  const handleStagePointerEnd = (e: React.PointerEvent) => {
    if (e.pointerType === 'touch') {
      activeTouchesRef.current.delete(e.pointerId);
      if (activeTouchesRef.current.size < 2) {
        pinchSnapshotRef.current = null;
      }
    }
  };

  // Mouse wheel pan / zoom
  const handleStageWheel = (e: React.WheelEvent) => {
    if (!docRef.current) return;
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.09 : 0.91;
      handleZoomAt(docRef.current.viewport.zoom * factor, e.clientX, e.clientY);
    } else {
      updateViewport({
        ...docRef.current.viewport,
        x: docRef.current.viewport.x - e.deltaX,
        y: docRef.current.viewport.y - e.deltaY,
      });
    }
  };

  const templateList: CreativeCanvasTemplateId[] = [
    'blank',
    'moodboard',
    'creative_journal',
    'character_board',
    'mind_map',
    'timeline',
    'scrapbook',
  ];

  const hiddenImportsEl = (
    <>
      <input
        ref={jsonImportRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file) return;
          void parseCreativeCanvasImport(file, language)
            .then((imported) => {
              onCreateCanvas(imported);
              onSelectCanvas(imported.id);
              showTempNotice(c.importJsonSuccess(imported.title));
            })
            .catch(() => {
              showTempNotice(c.importJsonError);
            });
        }}
      />
      <input
        ref={personalTplImportRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file) return;
          void parsePersonalTemplateImport(file, [
            'creative_canvas',
            'creative_canvas_element',
          ])
            .then((tpl) => {
              onSavePersonalTemplate?.(tpl);
              showTempNotice(c.importTemplateSuccess(tpl.title));
            })
            .catch(() => {
              showTempNotice(c.importTemplateError);
            });
        }}
      />
    </>
  );

  if (!doc) {
    return (
      <div className="flex flex-col h-full min-w-0 bg-[#F6F5F0] dark:bg-[#161715] overflow-y-auto">
        {hiddenImportsEl}
        <header className="px-4 py-3 bg-[#FAF9F5] dark:bg-[#1C1D1B] border-b border-[#1E1F1C]/10 dark:border-white/10 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <h2 className="text-sm font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
            {c.title}
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleCreateCanvasByTemplate('blank')}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#2F5E4E] hover:bg-[#264D40] text-white text-xs font-medium cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{c.newCanvas}</span>
            </button>
            <button
              type="button"
              onClick={() => jsonImportRef.current?.click()}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/15 text-xs text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#EFECE5] dark:hover:bg-white/10 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{c.importCanvasJson}</span>
            </button>
            {onSavePersonalTemplate && (
              <button
                type="button"
                onClick={() => personalTplImportRef.current?.click()}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/15 text-xs text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#EFECE5] dark:hover:bg-white/10 cursor-pointer"
              >
                <LayoutTemplate className="w-3.5 h-3.5" />
                <span>{c.importTemplateJsonBtn}</span>
              </button>
            )}
          </div>
        </header>

        <div className="flex-1 flex items-center justify-center p-4 sm:p-8">
          <div className="w-full max-w-2xl rounded-2xl bg-[#FAF9F5] dark:bg-[#1C1D1B] border border-[#1E1F1C]/10 dark:border-white/12 shadow-sm p-6 sm:p-8 space-y-5">
            <div className="text-center space-y-1.5">
              <h3 className="text-base font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                {c.emptyZeroCanvasesTitle}
              </h3>
              <p className="text-xs text-[#6E6C66] dark:text-[#9D9A93] leading-relaxed">
                {c.emptyZeroCanvasesDesc}
              </p>
            </div>

            <div className="flex justify-center">
              <button
                type="button"
                onClick={() => handleCreateCanvasByTemplate('blank')}
                className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#2F5E4E] hover:bg-[#264D40] text-white text-xs font-medium cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>{c.newCanvas}</span>
              </button>
            </div>

            <div className="space-y-2 pt-3 border-t border-[#1E1F1C]/8 dark:border-white/10">
              <div className="text-xs font-medium text-[#5D5B55] dark:text-[#A8A49B]">
                {c.templatesTitle}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {templateList
                  .filter((id) => id !== 'blank')
                  .map((tplId) => (
                    <button
                      key={tplId}
                      type="button"
                      onClick={() => handleCreateCanvasByTemplate(tplId)}
                      className="text-left p-3 rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/12 hover:border-[#2F5E4E] transition-colors cursor-pointer"
                    >
                      <div className="text-xs font-medium text-[#1E1F1C] dark:text-[#ECEAE4]">
                        {c.templates[tplId]}
                      </div>
                      <div className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93] mt-0.5">
                        {c.templates[`${tplId}Desc` as const]}
                      </div>
                    </button>
                  ))}
              </div>
            </div>

            {canvasPersonalTemplates.length > 0 && (
              <div className="space-y-2 pt-3 border-t border-[#1E1F1C]/8 dark:border-white/10">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-[#5D5B55] dark:text-[#A8A49B]">
                    {c.personalTemplatesTitle}
                  </span>
                  <span className="text-[10.5px] px-2 py-0.5 rounded bg-[#EBF2EF] dark:bg-[#22352E] text-[#2F5E4E] dark:text-[#78C4A8]">
                    {c.personalTemplatesBadge}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {canvasPersonalTemplates.map((tpl) => (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => handleCreateCanvasFromPersonalTemplate(tpl)}
                      className="text-left p-3 rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/12 hover:border-[#2F5E4E] cursor-pointer"
                    >
                      <div className="text-xs font-medium text-[#1E1F1C] dark:text-[#ECEAE4] truncate">
                        {tpl.title}
                      </div>
                      <div className="text-[11px] text-[#2F5E4E] dark:text-[#78C4A8] mt-1">
                        {c.applyPersonalTemplateBtn}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {statusNotice && (
              <p className="text-xs text-center text-[#2F5E4E] dark:text-[#78C4A8] pt-1">
                {statusNotice}
              </p>
            )}
          </div>
        </div>
      </div>
    );
  }

  const bgInfo = resolveCanvasBackgroundInfo(doc);
  const isDarkBg = bgInfo.isDark;
  const zoomPercent = Math.round((doc.viewport.zoom || 1) * 100);
  const stageBounds = stageRef.current?.getBoundingClientRect();

  const backgroundStyle = (): React.CSSProperties => {
    const z = doc.viewport.zoom || 1;
    const ox = doc.viewport.x;
    const oy = doc.viewport.y;
    if (bgInfo.isTransparent) {
      return {
        backgroundColor: '#F5F5F4',
        backgroundImage:
          'conic-gradient(#E6E5E1 90deg, #FFFFFF 90deg 180deg, #E6E5E1 180deg 270deg, #FFFFFF 270deg)',
        backgroundSize: '20px 20px',
      };
    }
    const baseColor = bgInfo.baseColor ?? '#FFFFFF';
    if (doc.background === 'dotted') {
      const step = Math.max(8, 24 * z);
      return {
        backgroundColor: baseColor,
        backgroundImage: `radial-gradient(${bgInfo.dotRgba} 1.2px, transparent 1.2px)`,
        backgroundSize: `${step}px ${step}px`,
        backgroundPosition: `${ox}px ${oy}px`,
      };
    }
    if (doc.background === 'grid') {
      const step = Math.max(10, 32 * z);
      return {
        backgroundColor: baseColor,
        backgroundImage: `linear-gradient(to right, ${bgInfo.gridRgba} 1px, transparent 1px), linear-gradient(to bottom, ${bgInfo.gridRgba} 1px, transparent 1px)`,
        backgroundSize: `${step}px ${step}px`,
        backgroundPosition: `${ox}px ${oy}px`,
      };
    }
    if (doc.background === 'lined') {
      const step = Math.max(12, 32 * z);
      return {
        backgroundColor: baseColor,
        backgroundImage: `linear-gradient(to bottom, transparent 96%, ${bgInfo.lineRgba} 96%)`,
        backgroundSize: `100% ${step}px`,
        backgroundPosition: `0px ${oy}px`,
      };
    }
    return { backgroundColor: baseColor };
  };

  const toolItems: Array<{
    id: ToolMode;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'select', label: c.tools.select, icon: MousePointer2 },
    { id: 'pan', label: c.tools.pan, icon: Hand },
    { id: 'pen', label: c.tools.pen, icon: PenTool },
    { id: 'pencil', label: c.tools.pencil, icon: Pencil },
    { id: 'highlighter', label: c.tools.highlighter, icon: Highlighter },
    { id: 'eraser', label: c.tools.eraser, icon: Eraser },
    { id: 'sticky', label: c.tools.sticky, icon: StickyNote },
    { id: 'text', label: c.tools.text, icon: TypeIcon },
    { id: 'shape', label: c.tools.shape, icon: Square },
    { id: 'line', label: c.tools.line, icon: Minus },
    { id: 'arrow', label: c.tools.arrow, icon: ArrowUpRight },
    { id: 'connector', label: c.tools.connector, icon: Spline },
    { id: 'frame', label: c.tools.frame, icon: FrameIcon },
  ];

  const totalSelectedCount =
    selectedElementIds.length + selectedStrokeIds.length + selectedConnectionIds.length;
  const hasSelection = totalSelectedCount > 0;

  const selectedElementsList = doc.elements.filter((el) =>
    selectedElementIds.includes(el.id)
  );
  const selectedStrokesList = doc.strokes.filter((st) =>
    selectedStrokeIds.includes(st.id)
  );
  const singleSelectedEl =
    selectedElementsList.length === 1 && selectedStrokeIds.length === 0
      ? selectedElementsList[0]
      : null;

  const anySelectedLocked =
    selectedElementsList.some((el) => el.locked) ||
    selectedStrokesList.some((st) => st.locked);
  const allSelectedLocked =
    hasSelection &&
    selectedElementsList.every((el) => el.locked) &&
    selectedStrokesList.every((st) => st.locked) &&
    doc.connections
      .filter((cn) => selectedConnectionIds.includes(cn.id))
      .every((cn) => cn.locked);

  const anySelectedGrouped =
    selectedElementsList.some((el) => Boolean(el.groupId)) ||
    selectedStrokesList.some((st) => Boolean(st.groupId));

  const hasLinkedSelection = selectedElementsList.some(
    (el) => el.kind === 'linked_material'
  );
  const selectedUnlockedShapes = selectedElementsList.filter(
    (el) => el.kind === 'shape' && !el.locked
  );
  const hasClosedShapeSelected = selectedUnlockedShapes.some(
    (el) => !isOpenStrokeShape(el.shapeType ?? 'rounded_rect')
  );
  const isDrawingTool = tool === 'pen' || tool === 'pencil' || tool === 'highlighter';
  const allConnections = draftConnection
    ? [...doc.connections, draftConnection]
    : doc.connections;

  const cropTargetElement = cropTargetId
    ? doc.elements.find((e) => e.id === cropTargetId) ?? null
    : null;

  // Ordered layers list (top-to-bottom) for Layers popover
  const orderedLayerRows = useMemo(() => {
    const describeElement = (el: CreativeCanvasElement) => {
      if (el.kind === 'frame') return `${c.layerFrameLabel}: ${el.title || c.frameTitlePlaceholder}`;
      if (el.kind === 'image') return `${c.layerImageLabel}: ${el.fileName || el.title || ''}`;
      if (el.kind === 'file') return `${c.layerFileLabel}: ${el.fileName || el.title || ''}`;
      if (el.kind === 'sticky_note')
        return `${c.layerStickyLabel}${el.text ? `: ${el.text.slice(0, 18)}` : ''}`;
      if (el.kind === 'text_box')
        return `${c.layerTextLabel}${el.text ? `: ${el.text.slice(0, 18)}` : ''}`;
      if (el.kind === 'shape')
        return `${c.layerShapeLabel} (${c.shapes[el.shapeType ?? 'rounded_rect']})`;
      return `${c.layerLinkedLabel}: ${el.title || ''}`;
    };

    const rows = [
      ...doc.elements.map((el) => ({
        type: 'el' as const,
        id: el.id,
        zIndex: el.zIndex,
        locked: Boolean(el.locked),
        label: describeElement(el),
      })),
      ...doc.strokes.map((st, i) => ({
        type: 'st' as const,
        id: st.id,
        zIndex: st.zIndex,
        locked: Boolean(st.locked),
        label: `${c.layerStrokeLabel} #${i + 1}`,
      })),
    ];
    return rows.sort((a, b) => b.zIndex - a.zIndex);
  }, [doc.elements, doc.strokes, c]);

  return (
    <div className="flex flex-col h-full min-w-0 bg-[#F6F5F0] dark:bg-[#161715] overflow-hidden select-none">
      {hiddenImportsEl}
      {/* Hidden File Inputs */}
      <input
        ref={imageUploadRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files) void insertUploadedFiles(e.target.files, 'image');
          e.target.value = '';
        }}
      />
      <input
        ref={replaceImageInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void handleReplaceImageFile(f);
        }}
      />
      <input
        ref={fileUploadRef}
        type="file"
        accept=".txt,.md,.pdf,.json,.csv,.doc,.docx,text/*"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files) void insertUploadedFiles(e.target.files, 'file');
          e.target.value = '';
        }}
      />

      {/* Top Header Bar */}
      <header className="px-3 sm:px-4 py-2 bg-[#FAF9F5] dark:bg-[#1C1D1B] border-b border-[#1E1F1C]/10 dark:border-white/10 flex flex-wrap items-center justify-between gap-2 shrink-0 relative z-30">
        {/* Left: Canvas Switcher + Archive Filter + New / Templates */}
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          {archivedCanvases.length > 0 && (
            <div className="flex items-center rounded-md bg-[#EFECE5] dark:bg-[#262825] p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => {
                  setCanvasFilter('active');
                  if (doc.isArchived && activeCanvases[0]) {
                    onSelectCanvas(activeCanvases[0].id);
                  }
                }}
                className={`px-2 py-1 rounded cursor-pointer ${
                  canvasFilter === 'active'
                    ? 'bg-white dark:bg-[#1C1D1B] text-[#1E1F1C] dark:text-[#ECEAE4] font-medium shadow-2xs'
                    : 'text-[#5D5B55] dark:text-[#9D9A93]'
                }`}
              >
                {c.showActiveCanvases}
              </button>
              <button
                type="button"
                onClick={() => {
                  setCanvasFilter('archived');
                  if (!doc.isArchived && archivedCanvases[0]) {
                    onSelectCanvas(archivedCanvases[0].id);
                  }
                }}
                className={`px-2 py-1 rounded cursor-pointer ${
                  canvasFilter === 'archived'
                    ? 'bg-white dark:bg-[#1C1D1B] text-[#1E1F1C] dark:text-[#ECEAE4] font-medium shadow-2xs'
                    : 'text-[#5D5B55] dark:text-[#9D9A93]'
                }`}
              >
                {c.showArchivedCanvases} ({archivedCanvases.length})
              </button>
            </div>
          )}

          <div className="relative flex items-center">
            <select
              value={doc.id}
              onChange={(e) => {
                const val = e.target.value;
                if (val === '__new_canvas__') {
                  handleCreateCanvasByTemplate('blank');
                  return;
                }
                onSelectCanvas(val);
              }}
              aria-label={c.title}
              className="max-w-[140px] sm:max-w-[195px] pl-2.5 pr-6 py-1.5 text-xs font-semibold rounded-lg bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4] appearance-none cursor-pointer truncate"
            >
              {displayedCanvases.map((cv) => (
                <option key={cv.id} value={cv.id}>
                  {cv.title}
                  {cv.isArchived ? ` (${c.archivedTag})` : ''}
                </option>
              ))}
              <option value="__new_canvas__">+ {c.newCanvas}</option>
            </select>
            <ChevronDown className="w-3.5 h-3.5 text-[#6E6C66] absolute right-2 pointer-events-none" />
          </div>

          {editingCanvasTitle ? (
            <input
              type="text"
              autoFocus
              value={doc.title}
              onChange={(e) =>
                commitDocUpdate((prev) => ({ ...prev, title: e.target.value }), false)
              }
              onBlur={() => setEditingCanvasTitle(false)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') setEditingCanvasTitle(false);
              }}
              className="w-32 sm:w-44 px-2 py-1 text-xs rounded bg-white dark:bg-[#232421] border border-[#2F5E4E] text-[#1E1F1C] dark:text-[#ECEAE4]"
            />
          ) : (
            <button
              type="button"
              onClick={() => setEditingCanvasTitle(true)}
              title={c.renameCanvas}
              aria-label={c.renameCanvas}
              className="hidden sm:inline-flex items-center gap-1 px-2 py-1 rounded text-xs text-[#5D5B55] dark:text-[#A8A49B] hover:bg-[#EFECE5] dark:hover:bg-white/10 cursor-pointer"
            >
              <Pencil className="w-3 h-3" />
            </button>
          )}

          {workspaceMode === 'ai' && (() => {
            const isBuddyAllowed = isResourceAuthorisedForBuddy(
              doc.buddyAccess,
              DEFAULT_BUDDY_ID
            );
            const currentStatus: ContentStatus = doc.contentStatus ?? 'current';
            return (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() =>
                    commitDocUpdate((prev) => ({
                      ...prev,
                      buddyAccess: {
                        allowAllBuddies: !isBuddyAllowed,
                        buddyPermissions: {},
                      },
                    }))
                  }
                  title={
                    isBuddyAllowed
                      ? t.buddyContext.permissions.buddyReadOn
                      : t.buddyContext.permissions.buddyReadOff
                  }
                  aria-label={
                    isBuddyAllowed
                      ? t.buddyContext.permissions.buddyReadOn
                      : t.buddyContext.permissions.buddyReadOff
                  }
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] transition-colors cursor-pointer ${
                    isBuddyAllowed
                      ? 'bg-[#EBF2EF] dark:bg-[#22352E] border-[#2F5E4E]/35 text-[#2F5E4E] dark:text-[#78C4A8] font-medium'
                      : 'bg-white dark:bg-[#232421] border-[#1E1F1C]/12 dark:border-white/15 text-[#5D5B55] dark:text-[#A8A49B] hover:bg-[#EFECE5] dark:hover:bg-white/10'
                  }`}
                >
                  {isBuddyAllowed ? (
                    <Shield className="w-3 h-3 shrink-0" />
                  ) : (
                    <ShieldOff className="w-3 h-3 shrink-0" />
                  )}
                  <span className="hidden xl:inline">
                    {isBuddyAllowed
                      ? t.buddyContext.permissions.buddyReadOn
                      : t.buddyContext.permissions.buddyReadOff}
                  </span>
                </button>

                <select
                  value={currentStatus}
                  onChange={(e) => {
                    const nextStatus = e.target.value as ContentStatus;
                    commitDocUpdate((prev) => ({
                      ...prev,
                      contentStatus: nextStatus,
                      contentStatusUpdatedAt: Date.now(),
                    }));
                  }}
                  aria-label={t.buddyContext.contentStatusLabel}
                  className={`hidden md:inline-block px-2 py-1 text-[11px] rounded-md border bg-white dark:bg-[#232421] cursor-pointer focus:outline-none ${
                    currentStatus === 'outdated' || currentStatus === 'incorrect'
                      ? 'border-amber-400/70 text-amber-800 dark:text-amber-300'
                      : 'border-[#1E1F1C]/12 dark:border-white/15 text-[#4F4D47] dark:text-[#C2BEB5]'
                  }`}
                >
                  {(
                    [
                      'current',
                      'outdated',
                      'incorrect',
                      'needs_review',
                      'unverified',
                    ] as ContentStatus[]
                  ).map((st) => (
                    <option key={st} value={st}>
                      {t.buddyContext.contentStatuses[st]}
                    </option>
                  ))}
                </select>
              </div>
            );
          })()}

          {/* Instant Blank Canvas + Optional Template Chooser */}
          <div className="relative flex items-center">
            <button
              type="button"
              onClick={() => handleCreateCanvasByTemplate('blank')}
              title={c.newCanvas}
              aria-label={c.newCanvas}
              className="p-1.5 rounded-l-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#EFECE5] dark:hover:bg-white/10 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setTemplatePopoverOpen((v) => !v)}
              title={c.newFromTemplate}
              aria-label={c.newFromTemplate}
              className="px-1.5 py-1.5 rounded-r-md bg-white dark:bg-[#232421] border border-l-0 border-[#1E1F1C]/12 dark:border-white/15 text-[#5D5B55] dark:text-[#A8A49B] hover:bg-[#EFECE5] dark:hover:bg-white/10 cursor-pointer"
            >
              <LayoutTemplate className="w-3.5 h-3.5" />
            </button>

            {templatePopoverOpen && (
              <div
                onPointerDown={(e) => e.stopPropagation()}
                className="absolute left-0 top-full mt-1.5 w-80 sm:w-96 max-h-[80vh] overflow-y-auto rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/15 shadow-xl p-3 z-50 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                    {c.templatesTitle}
                  </div>
                  <button
                    type="button"
                    onClick={() => setTemplatePopoverOpen(false)}
                    className="p-1 rounded hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <p className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93] leading-relaxed">
                  {c.templatesDesc}
                </p>
                <div className="space-y-1 max-h-52 overflow-y-auto pr-0.5">
                  {templateList.map((tplId) => (
                    <button
                      key={tplId}
                      type="button"
                      onClick={() => handleCreateCanvasByTemplate(tplId)}
                      className={`w-full text-left px-2.5 py-2 rounded-lg border transition-colors cursor-pointer ${
                        tplId === 'blank'
                          ? 'bg-[#EBF2EF]/70 dark:bg-[#22352E]/60 border-[#2F5E4E]/30'
                          : 'bg-[#FAF9F5] dark:bg-[#171816] border-[#1E1F1C]/8 dark:border-white/10 hover:border-[#2F5E4E]/40'
                      }`}
                    >
                      <div className="text-xs font-medium text-[#1E1F1C] dark:text-[#ECEAE4]">
                        {c.templates[tplId]}
                      </div>
                      <div className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93] mt-0.5">
                        {c.templates[`${tplId}Desc` as const]}
                      </div>
                    </button>
                  ))}
                </div>

                {/* Private Personal Templates */}
                {onSavePersonalTemplate && (
                  <div className="pt-2.5 border-t border-[#1E1F1C]/10 dark:border-white/10 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                        {c.personalTemplatesTitle}
                      </span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#EBF2EF] dark:bg-[#22352E] text-[#2F5E4E] dark:text-[#78C4A8]">
                        {c.personalTemplatesBadge}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93] leading-snug">
                      {c.personalTemplatesDesc}
                    </p>

                    <div className="space-y-1.5">
                      <input
                        type="text"
                        value={personalTplName}
                        onChange={(e) => setPersonalTplName(e.target.value)}
                        placeholder={c.personalTemplateNamePlaceholder}
                        className="w-full px-2.5 py-1.5 text-xs rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4] focus:outline-none focus:border-[#2F5E4E]"
                      />
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleSaveAsPersonalTemplate(false)}
                          className="flex-1 px-2.5 py-1.5 rounded-lg bg-[#2F5E4E] hover:bg-[#264D40] text-white text-[11px] font-medium cursor-pointer"
                        >
                          {c.saveAsPersonalTemplateBtn}
                        </button>
                        {selectedElementIds.length > 0 && (
                          <button
                            type="button"
                            onClick={() => handleSaveAsPersonalTemplate(true)}
                            className="px-2.5 py-1.5 rounded-lg bg-[#EBF2EF] dark:bg-[#22352E] text-[#2F5E4E] dark:text-[#78C4A8] text-[11px] font-medium cursor-pointer"
                          >
                            {c.saveSelectionAsTemplateBtn}
                          </button>
                        )}
                      </div>
                    </div>

                    {canvasPersonalTemplates.length === 0 ? (
                      <p className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93] py-1">
                        {c.personalTemplateEmpty}
                      </p>
                    ) : (
                      <div className="space-y-1.5 max-h-48 overflow-y-auto pr-0.5">
                        {canvasPersonalTemplates.map((tpl) => (
                          <div
                            key={tpl.id}
                            className="p-2 rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/10 dark:border-white/12 space-y-1.5"
                          >
                            <div className="flex items-center justify-between gap-1.5">
                              <span className="text-xs font-medium text-[#1E1F1C] dark:text-[#ECEAE4] truncate">
                                {tpl.title}
                              </span>
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => triggerDownloadPersonalTemplate(tpl)}
                                  title={c.exportTemplateJsonBtn}
                                  className="p-1 rounded hover:bg-black/5 dark:hover:bg-white/10 text-[#5D5B55] dark:text-[#A8A49B] cursor-pointer"
                                >
                                  <Download className="w-3 h-3" />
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
                                      {c.confirmDelete}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteTplId(null)}
                                      className="px-1.5 py-0.5 rounded bg-[#EFECE5] dark:bg-[#2A2C29] text-[10px] cursor-pointer"
                                    >
                                      {c.cancel}
                                    </button>
                                  </>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteTplId(tpl.id)}
                                    title={c.confirmDeleteTemplate}
                                    className="p-1 rounded hover:text-red-700 dark:hover:text-red-400 text-[#5D5B55] dark:text-[#A8A49B] cursor-pointer"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                  </button>
                                )}
                              </div>
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {tpl.scope === 'creative_canvas' && (
                                <button
                                  type="button"
                                  onClick={() => handleCreateCanvasFromPersonalTemplate(tpl)}
                                  className="px-2 py-1 rounded bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/15 text-[11px] text-[#1E1F1C] dark:text-[#ECEAE4] hover:border-[#2F5E4E] cursor-pointer"
                                >
                                  {c.applyPersonalTemplateBtn}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleInsertPersonalTemplateElements(tpl)}
                                className="px-2 py-1 rounded bg-[#EBF2EF] dark:bg-[#22352E] text-[#2F5E4E] dark:text-[#78C4A8] text-[11px] font-medium cursor-pointer"
                              >
                                {c.insertTemplateElementsBtn}
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => personalTplImportRef.current?.click()}
                      className="w-full flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#EFECE5] dark:bg-[#2A2C29] hover:bg-[#E5E1D8] dark:hover:bg-[#333632] text-[11px] font-medium text-[#1E1F1C] dark:text-[#ECEAE4] cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>{c.importTemplateJsonBtn}</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={handleDuplicateActiveCanvas}
            title={c.duplicateCanvas}
            aria-label={c.duplicateCanvas}
            className="hidden md:inline-flex p-1.5 rounded-md text-[#5D5B55] dark:text-[#A8A49B] hover:bg-[#EFECE5] dark:hover:bg-white/10 cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={handleToggleArchiveActiveCanvas}
            title={doc.isArchived ? c.unarchiveCanvas : c.archiveCanvas}
            aria-label={doc.isArchived ? c.unarchiveCanvas : c.archiveCanvas}
            className="hidden md:inline-flex p-1.5 rounded-md text-[#5D5B55] dark:text-[#A8A49B] hover:bg-[#EFECE5] dark:hover:bg-white/10 cursor-pointer"
          >
            {doc.isArchived ? (
              <ArchiveRestore className="w-3.5 h-3.5" />
            ) : (
              <Archive className="w-3.5 h-3.5" />
            )}
          </button>

          {canvases.length > 0 && !confirmDeleteCanvas && (
            <button
              type="button"
              onClick={() => setConfirmDeleteCanvas(true)}
              title={c.deleteCanvas}
              aria-label={c.deleteCanvas}
              className="hidden md:inline-flex p-1.5 rounded-md text-[#5D5B55] dark:text-[#A8A49B] hover:text-red-700 dark:hover:text-red-400 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}

          {confirmDeleteCanvas && (
            <div className="flex items-center gap-1 text-xs">
              <button
                type="button"
                onClick={() => {
                  onDeleteCanvas(doc.id);
                  setConfirmDeleteCanvas(false);
                }}
                className="px-2 py-1 rounded bg-red-700 text-white cursor-pointer"
              >
                {c.confirmDelete}
              </button>
              <button
                type="button"
                onClick={() => setConfirmDeleteCanvas(false)}
                className="px-2 py-1 rounded bg-[#EFECE5] dark:bg-[#2A2C29] cursor-pointer"
              >
                {c.cancel}
              </button>
            </div>
          )}

          {/* Live Autosave Indicator */}
          <span
            aria-live="polite"
            className={`hidden sm:inline-flex items-center gap-1 text-[11px] font-tabular ml-1 px-2 py-0.5 rounded ${
              saveState === 'error'
                ? 'bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300 font-medium'
                : saveState === 'saving'
                  ? 'text-[#5D5B55] dark:text-[#C2BEB5]'
                  : 'text-[#2F5E4E] dark:text-[#78C4A8]'
            }`}
          >
            {saveState === 'saving' ? (
              <>
                <Loader2 className="w-3 h-3 animate-spin" />
                <span>{c.saveStatusSaving}</span>
              </>
            ) : saveState === 'error' ? (
              <span>{c.saveStatusFailed}</span>
            ) : (
              <>
                <Check className="w-3 h-3" />
                <span className="hidden xl:inline">
                  {c.lastSavedAt(formatRelativeOrDate(doc.updatedAt, language))}
                </span>
                <span className="xl:hidden">{c.saveStatusSaved}</span>
              </>
            )}
          </span>
        </div>

        {/* Right: Undo/Redo, Layers, Background, Materials, Import/Export */}
        <div className="flex items-center gap-1.5">
          <div className="flex items-center rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/15 overflow-hidden">
            <button
              type="button"
              disabled={historyCounts.undo === 0}
              onClick={handleUndo}
              title={c.undo}
              aria-label={c.undo}
              className="p-1.5 text-[#4F4D47] dark:text-[#C2BEB5] hover:bg-[#EFECE5] dark:hover:bg-white/10 disabled:opacity-35 cursor-pointer"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={historyCounts.redo === 0}
              onClick={handleRedo}
              title={c.redo}
              aria-label={c.redo}
              className="p-1.5 border-l border-[#1E1F1C]/10 dark:border-white/12 text-[#4F4D47] dark:text-[#C2BEB5] hover:bg-[#EFECE5] dark:hover:bg-white/10 disabled:opacity-35 cursor-pointer"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Lightweight Layers Popover Button */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setLayersPopoverOpen((v) => !v)}
              title={c.layersBtn}
              aria-label={c.layersBtn}
              className={`hidden sm:flex items-center gap-1 px-2 py-1.5 text-xs rounded-md border cursor-pointer ${
                layersPopoverOpen
                  ? 'bg-[#EBF2EF] dark:bg-[#22352E] border-[#2F5E4E] text-[#2F5E4E] dark:text-[#78C4A8]'
                  : 'bg-white dark:bg-[#232421] border-[#1E1F1C]/12 dark:border-white/15 text-[#4F4D47] dark:text-[#C2BEB5] hover:bg-[#EFECE5] dark:hover:bg-white/10'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">{c.layersBtn}</span>
            </button>

            {layersPopoverOpen && (
              <div
                onPointerDown={(e) => e.stopPropagation()}
                className="absolute right-0 top-full mt-1.5 w-72 rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/15 shadow-xl p-3 z-50 space-y-2"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                    {c.layersTitle} ({orderedLayerRows.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => setLayersPopoverOpen(false)}
                    className="p-1 rounded hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                {orderedLayerRows.length === 0 ? (
                  <p className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93] py-2">
                    {c.layersEmpty}
                  </p>
                ) : (
                  <div className="max-h-64 overflow-y-auto space-y-1 pr-0.5">
                    {orderedLayerRows.map((row) => {
                      const isSel =
                        row.type === 'el'
                          ? selectedElementIds.includes(row.id)
                          : selectedStrokeIds.includes(row.id);
                      return (
                        <div
                          key={`${row.type}:${row.id}`}
                          className={`flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-lg border text-[11px] ${
                            isSel
                              ? 'bg-[#EBF2EF] dark:bg-[#22352E] border-[#2F5E4E]/45 text-[#1E1F1C] dark:text-[#ECEAE4]'
                              : 'bg-[#FAF9F5] dark:bg-[#171816] border-[#1E1F1C]/8 dark:border-white/10 text-[#4F4D47] dark:text-[#C2BEB5]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setTool('select');
                              if (row.type === 'el') {
                                setSelectedElementIds([row.id]);
                                setSelectedStrokeIds([]);
                              } else {
                                setSelectedStrokeIds([row.id]);
                                setSelectedElementIds([]);
                              }
                            }}
                            className="flex-1 min-w-0 text-left truncate cursor-pointer"
                          >
                            {row.label}
                          </button>
                          <div className="flex items-center gap-0.5 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                handleReorderLayer('forward', {
                                  type: row.type,
                                  id: row.id,
                                })
                              }
                              title={c.bringForward}
                              className="p-1 rounded hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer"
                            >
                              <ArrowUp className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleReorderLayer('backward', {
                                  type: row.type,
                                  id: row.id,
                                })
                              }
                              title={c.sendBackward}
                              className="p-1 rounded hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer"
                            >
                              <ArrowDown className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                commitDocUpdate((prev) => ({
                                  ...prev,
                                  elements:
                                    row.type === 'el'
                                      ? prev.elements.map((e) =>
                                          e.id === row.id
                                            ? { ...e, locked: !row.locked }
                                            : e
                                        )
                                      : prev.elements,
                                  strokes:
                                    row.type === 'st'
                                      ? prev.strokes.map((s) =>
                                          s.id === row.id
                                            ? { ...s, locked: !row.locked }
                                            : s
                                        )
                                      : prev.strokes,
                                }));
                              }}
                              title={row.locked ? c.unlockSelected : c.lockSelected}
                              className={`p-1 rounded hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer ${
                                row.locked ? 'text-amber-600 dark:text-amber-400' : ''
                              }`}
                            >
                              {row.locked ? (
                                <Lock className="w-3 h-3" />
                              ) : (
                                <Unlock className="w-3 h-3" />
                              )}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Canvas Background Surface & Colour Popover */}
          <div className="relative hidden sm:block">
            <button
              type="button"
              onClick={() => {
                setBgPopoverOpen((v) => !v);
                setLayersPopoverOpen(false);
                setTemplatePopoverOpen(false);
                setPalettePopoverOpen(false);
                setShapePickerOpen(false);
              }}
              title={c.backgroundLabel}
              aria-label={c.backgroundLabel}
              className={`flex items-center gap-1.5 px-2 py-1.5 text-xs rounded-md border cursor-pointer ${
                bgPopoverOpen
                  ? 'bg-[#EBF2EF] dark:bg-[#22352E] border-[#2F5E4E] text-[#2F5E4E] dark:text-[#78C4A8]'
                  : 'bg-white dark:bg-[#232421] border-[#1E1F1C]/12 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#EFECE5] dark:hover:bg-white/10'
              }`}
            >
              <span
                className="w-3.5 h-3.5 rounded-xs border border-black/20 dark:border-white/25 shrink-0"
                style={
                  bgInfo.isTransparent
                    ? {
                        backgroundImage:
                          'conic-gradient(#D8D6CF 90deg, #FFFFFF 90deg 180deg, #D8D6CF 180deg 270deg, #FFFFFF 270deg)',
                        backgroundSize: '8px 8px',
                      }
                    : { backgroundColor: bgInfo.baseColor ?? '#FFFFFF' }
                }
              />
              <span className="hidden lg:inline truncate max-w-[96px]">
                {c.backgrounds[doc.background]}
              </span>
              <ChevronDown className="w-3 h-3 opacity-65 shrink-0" />
            </button>

            {bgPopoverOpen && (
              <div
                onPointerDown={(e) => e.stopPropagation()}
                className="absolute right-0 top-full mt-1.5 w-80 max-h-[78vh] overflow-y-auto rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/15 shadow-xl p-3 z-50 space-y-3 text-xs"
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                    {c.backgroundLabel}
                  </span>
                  <button
                    type="button"
                    onClick={() => setBgPopoverOpen(false)}
                    className="p-1 rounded hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Surface Pattern */}
                <div className="space-y-1.5">
                  <div className="text-[11px] font-medium text-[#6E6C66] dark:text-[#9D9A93]">
                    {c.backgroundSurfaceLabel}
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {(
                      ['plain_white', 'dotted', 'grid', 'lined', 'transparent'] as CreativeCanvasBackground[]
                    ).map((patKey) => {
                      const activePat =
                        doc.background === patKey ||
                        (patKey === 'plain_white' &&
                          (doc.background === 'warm_paper' || doc.background === 'dark'));
                      return (
                        <button
                          key={patKey}
                          type="button"
                          onClick={() =>
                            commitDocUpdate((prev) => ({
                              ...prev,
                              background: patKey,
                              backgroundColor:
                                patKey === 'transparent'
                                  ? prev.backgroundColor
                                  : prev.backgroundColor ?? bgInfo.baseColor ?? '#FFFFFF',
                            }))
                          }
                          className={`px-2 py-1.5 rounded-md border text-[11px] truncate cursor-pointer ${
                            activePat
                              ? 'bg-[#EBF2EF] dark:bg-[#22352E] border-[#2F5E4E] text-[#2F5E4E] dark:text-[#78C4A8] font-medium'
                              : 'bg-[#FAF9F5] dark:bg-[#171816] border-[#1E1F1C]/10 dark:border-white/12 text-[#4F4D47] dark:text-[#C2BEB5]'
                          }`}
                        >
                          {c.backgrounds[patKey]}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Curated Comfortable Presets (Light, Greys, Dark, Warm Pastels, Cool Pastels) */}
                <div className="space-y-2.5 pt-1 border-t border-[#1E1F1C]/10 dark:border-white/10">
                  {CANVAS_BACKGROUND_PRESET_GROUPS.map((group) => (
                    <div key={group.key} className="space-y-1">
                      <div className="text-[10.5px] font-medium text-[#6E6C66] dark:text-[#9D9A93]">
                        {c.backgroundGroups[group.key]}
                      </div>
                      <div className="grid grid-cols-5 gap-1.5">
                        {group.colors.map((swatch) => {
                          const selectedSwatch =
                            !bgInfo.isTransparent &&
                            (bgInfo.baseColor ?? '').toUpperCase() ===
                              swatch.hex.toUpperCase();
                          return (
                            <button
                              key={swatch.hex}
                              type="button"
                              onClick={() =>
                                commitDocUpdate((prev) => ({
                                  ...prev,
                                  background:
                                    prev.background === 'dotted' ||
                                    prev.background === 'grid' ||
                                    prev.background === 'lined'
                                      ? prev.background
                                      : 'plain_white',
                                  backgroundColor: swatch.hex,
                                }))
                              }
                              style={{ backgroundColor: swatch.hex }}
                              title={`${swatch.name} (${swatch.hex})`}
                              aria-label={`${swatch.name} (${swatch.hex})`}
                              className={`h-7 rounded-md border cursor-pointer transition-transform active:scale-95 ${
                                selectedSwatch
                                  ? 'ring-2 ring-[#2F5E4E] dark:ring-[#78C4A8] ring-offset-1 border-[#1E1F1C]'
                                  : 'border-black/20 dark:border-white/20'
                              }`}
                            />
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Custom Background Colour Picker */}
                <div className="pt-2 border-t border-[#1E1F1C]/10 dark:border-white/10 space-y-2">
                  <button
                    type="button"
                    onClick={() => setBgCustomPickerOpen((v) => !v)}
                    className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/12 text-[#1E1F1C] dark:text-[#ECEAE4] hover:border-[#2F5E4E] cursor-pointer"
                  >
                    <span className="font-medium">{c.backgroundCustomColorLabel}</span>
                    <span className="flex items-center gap-1.5 font-mono text-[10.5px]">
                      <span
                        className="w-4 h-4 rounded border border-black/20"
                        style={{ backgroundColor: bgInfo.baseColor ?? '#FFFFFF' }}
                      />
                      <span>{bgInfo.baseColor ?? '#FFFFFF'}</span>
                    </span>
                  </button>
                  {bgCustomPickerOpen && (
                    <ColorPickerPanel
                      compact
                      color={bgInfo.baseColor ?? '#FFFFFF'}
                      onChangeColor={(hex) =>
                        commitDocUpdate((prev) => ({
                          ...prev,
                          background:
                            prev.background === 'dotted' ||
                            prev.background === 'grid' ||
                            prev.background === 'lined'
                              ? prev.background
                              : 'plain_white',
                          backgroundColor: hex,
                        }))
                      }
                      savedColors={savedCustomColors}
                      onSaveCustomColor={(hex) =>
                        setSavedCustomColors(saveCustomColor(hex))
                      }
                      onRemoveCustomColor={(hex) =>
                        setSavedCustomColors(removeCustomColor(hex))
                      }
                    />
                  )}
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setMessyImportOpen(true)}
            title={c.importFromMessySpace}
            className="hidden sm:flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#EFECE5] dark:hover:bg-white/10 cursor-pointer"
          >
            <Link2 className="w-3.5 h-3.5 text-[#2F5E4E] dark:text-[#6BAF96]" />
            <span className="hidden lg:inline">{c.importFromMessySpace}</span>
          </button>

          <button
            type="button"
            onClick={() => imageUploadRef.current?.click()}
            title={c.uploadImage}
            aria-label={c.uploadImage}
            className="hidden md:inline-flex p-1.5 rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/15 text-[#4F4D47] dark:text-[#C2BEB5] hover:bg-[#EFECE5] dark:hover:bg-white/10 cursor-pointer"
          >
            <ImageIcon className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => fileUploadRef.current?.click()}
            title={c.uploadFile}
            aria-label={c.uploadFile}
            className="hidden md:inline-flex p-1.5 rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/15 text-[#4F4D47] dark:text-[#C2BEB5] hover:bg-[#EFECE5] dark:hover:bg-white/10 cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => jsonImportRef.current?.click()}
            title={c.importCanvasJson}
            aria-label={c.importCanvasJson}
            className="hidden lg:inline-flex p-1.5 rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/15 text-[#4F4D47] dark:text-[#C2BEB5] hover:bg-[#EFECE5] dark:hover:bg-white/10 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setExportModalState({ open: true })}
            className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-md bg-[#2F5E4E] hover:bg-[#264D40] text-white cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{c.exportCanvas}</span>
          </button>
        </div>
      </header>

      {/* Desktop/Tablet Tool & Style Strip */}
      <div className="hidden md:flex flex-wrap items-center justify-between gap-2 px-4 py-1.5 bg-[#EFECE5] dark:bg-[#191A18] border-b border-[#1E1F1C]/10 dark:border-white/10 shrink-0 relative z-20">
        <div className="flex flex-wrap items-center gap-1">
          {toolItems.map((item) => {
            if (item.id === 'shape') {
              const active = tool === 'shape';
              return (
                <div key="shape" className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      setTool('shape');
                      setShapePickerOpen((v) => !v);
                      setPalettePopoverOpen(false);
                      setBgPopoverOpen(false);
                      setLayersPopoverOpen(false);
                    }}
                    title={`${c.shapeLibraryTitle}: ${c.shapes[shapeKind]}`}
                    aria-label={`${c.shapeLibraryTitle}: ${c.shapes[shapeKind]}`}
                    aria-pressed={active}
                    className={`flex items-center gap-1 px-2 py-1.5 rounded-md text-xs transition-colors cursor-pointer ${
                      active || shapePickerOpen
                        ? 'bg-[#2F5E4E] text-white font-medium shadow-xs'
                        : 'text-[#4F4D47] dark:text-[#C2BEB5] hover:bg-white/70 dark:hover:bg-white/10'
                    }`}
                  >
                    <ShapeIconPreview shapeType={shapeKind} className="w-3.5 h-3.5" />
                    <span className="hidden xl:inline">{c.shapes[shapeKind]}</span>
                    <ChevronDown className="w-3 h-3 opacity-80" />
                  </button>

                  {shapePickerOpen && (
                    <div
                      onPointerDown={(e) => e.stopPropagation()}
                      className="absolute left-0 top-full mt-1.5 w-[340px] max-h-[72vh] overflow-y-auto rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/15 shadow-xl p-3 z-50 space-y-3"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                          {c.shapeLibraryTitle}
                        </span>
                        <button
                          type="button"
                          onClick={() => setShapePickerOpen(false)}
                          className="p-1 rounded hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      {SHAPE_LIBRARY_GROUPS.map((grp) => (
                        <div key={grp.category} className="space-y-1.5">
                          <div className="text-[10.5px] font-medium text-[#6E6C66] dark:text-[#9D9A93]">
                            {c.shapeGroups[grp.category]}
                          </div>
                          <div className="grid grid-cols-5 gap-1.5">
                            {grp.shapes.map((st) => {
                              const selectedShape = shapeKind === st;
                              return (
                                <button
                                  key={st}
                                  type="button"
                                  onClick={() => {
                                    setShapeKind(st);
                                    setTool('shape');
                                    setShapePickerOpen(false);
                                  }}
                                  title={c.shapes[st]}
                                  aria-label={c.shapes[st]}
                                  className={`flex flex-col items-center justify-center gap-1 p-1.5 rounded-lg border cursor-pointer transition-colors ${
                                    selectedShape
                                      ? 'bg-[#EBF2EF] dark:bg-[#22352E] border-[#2F5E4E] text-[#2F5E4E] dark:text-[#78C4A8]'
                                      : 'bg-[#FAF9F5] dark:bg-[#171816] border-[#1E1F1C]/10 dark:border-white/10 text-[#4F4D47] dark:text-[#C2BEB5] hover:border-[#2F5E4E]/50'
                                  }`}
                                >
                                  <ShapeIconPreview shapeType={st} className="w-5 h-5" />
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            }

            const Icon = item.icon;
            const active = tool === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectTool(item.id)}
                title={item.label}
                aria-label={item.label}
                aria-pressed={active}
                className={`flex items-center gap-1 px-2 py-1.5 rounded-md text-xs transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#2F5E4E] text-white font-medium shadow-xs'
                    : 'text-[#4F4D47] dark:text-[#C2BEB5] hover:bg-white/70 dark:hover:bg-white/10'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span className="hidden xl:inline">{item.label}</span>
              </button>
            );
          })}

          {/* Optional Creative Element Presets Popover */}
          <div className="relative pl-1 ml-1 border-l border-[#1E1F1C]/12 dark:border-white/15">
            <button
              type="button"
              onClick={() => {
                setPresetPopoverOpen((v) => !v);
                setShapePickerOpen(false);
                setPalettePopoverOpen(false);
                setBgPopoverOpen(false);
                setLayersPopoverOpen(false);
              }}
              title={c.presetElementsTitle}
              aria-label={c.presetElementsBtn}
              className={`flex items-center gap-1 px-2 py-1.5 rounded-md text-xs transition-colors cursor-pointer ${
                presetPopoverOpen
                  ? 'bg-[#EBF2EF] dark:bg-[#22352E] border border-[#2F5E4E] text-[#2F5E4E] dark:text-[#78C4A8] font-medium'
                  : 'text-[#4F4D47] dark:text-[#C2BEB5] hover:bg-white/70 dark:hover:bg-white/10'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 text-[#2F5E4E] dark:text-[#78C4A8]" />
              <span className="hidden lg:inline">{c.presetElementsBtn}</span>
              <ChevronDown className="w-3 h-3 opacity-70" />
            </button>

            {presetPopoverOpen && (
              <div
                onPointerDown={(e) => e.stopPropagation()}
                className="absolute left-0 top-full mt-1.5 w-72 sm:w-80 max-h-[75vh] overflow-y-auto rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/15 shadow-xl p-3 z-50 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                    {c.presetElementsTitle}
                  </span>
                  <button
                    type="button"
                    onClick={() => setPresetPopoverOpen(false)}
                    className="p-1 rounded hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <p className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93] leading-relaxed">
                  {c.presetElementsDesc}
                </p>
                <div className="space-y-1.5">
                  {ALL_CANVAS_PRESET_KINDS.map((kind) => (
                    <button
                      key={kind}
                      type="button"
                      onClick={() => handleInsertElementPreset(kind)}
                      className="w-full text-left px-2.5 py-2 rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/8 dark:border-white/10 hover:border-[#2F5E4E] transition-colors cursor-pointer"
                    >
                      <div className="text-xs font-medium text-[#1E1F1C] dark:text-[#ECEAE4]">
                        {c.presets[kind]}
                      </div>
                      <div className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93] mt-0.5">
                        {c.presetsDesc[kind]}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Stroke / Fill / Drawing Opacity / Full Colour Picker / Typography Controls */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {/* Active Stroke & Fill Swatch Triggers */}
          <div className="relative flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setPaletteTarget('stroke');
                setPalettePopoverOpen((v) => (paletteTarget === 'stroke' ? !v : true));
                setShapePickerOpen(false);
                setBgPopoverOpen(false);
              }}
              title={`${c.strokeColor}: ${strokeColor}`}
              aria-label={`${c.strokeColor}: ${strokeColor}`}
              className="flex items-center gap-1.5 px-2 py-1 rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4] hover:border-[#2F5E4E] cursor-pointer"
            >
              <span
                className="w-3.5 h-3.5 rounded-full border border-black/25 dark:border-white/25 shrink-0"
                style={{ backgroundColor: strokeColor }}
              />
              <span className="hidden xl:inline text-[11px]">{c.strokeColor}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setPaletteTarget('fill');
                setPalettePopoverOpen((v) => (paletteTarget === 'fill' ? !v : true));
                setShapePickerOpen(false);
                setBgPopoverOpen(false);
              }}
              title={`${c.fillColor}: ${fillColor}`}
              aria-label={`${c.fillColor}: ${fillColor}`}
              className="flex items-center gap-1.5 px-2 py-1 rounded-md bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4] hover:border-[#2F5E4E] cursor-pointer"
            >
              <span
                className="w-3.5 h-3.5 rounded-xs border border-black/25 dark:border-white/25 shrink-0"
                style={{ backgroundColor: hexToRgbaCss(fillColor, fillOpacity) }}
              />
              <span className="hidden xl:inline text-[11px]">{c.fillColor}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setPalettePopoverOpen((v) => !v);
                setShapePickerOpen(false);
                setBgPopoverOpen(false);
              }}
              title={c.paletteTitle}
              aria-label={c.paletteTitle}
              className={`flex items-center gap-1 px-2 py-1 rounded-md border cursor-pointer ${
                palettePopoverOpen
                  ? 'bg-[#EBF2EF] dark:bg-[#22352E] border-[#2F5E4E] text-[#2F5E4E] dark:text-[#78C4A8]'
                  : 'bg-white dark:bg-[#232421] border-[#1E1F1C]/12 dark:border-white/15 text-[#4F4D47] dark:text-[#C2BEB5]'
              }`}
            >
              <Palette className="w-3.5 h-3.5" />
            </button>

            {palettePopoverOpen && (
              <div
                onPointerDown={(e) => e.stopPropagation()}
                className="absolute right-0 top-full mt-1.5 w-80 max-h-[78vh] overflow-y-auto rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/15 shadow-xl p-3 z-50 space-y-2.5 text-xs"
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                    {c.paletteTitle}
                  </span>
                  <button
                    type="button"
                    onClick={() => setPalettePopoverOpen(false)}
                    className="p-1 rounded hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Target Switcher: Stroke / Fill / Text */}
                <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-[#EFECE5] dark:bg-[#171816] text-[11px]">
                  <button
                    type="button"
                    onClick={() => setPaletteTarget('stroke')}
                    className={`py-1 rounded-md cursor-pointer ${
                      paletteTarget === 'stroke'
                        ? 'bg-white dark:bg-[#232421] font-medium text-[#1E1F1C] dark:text-[#ECEAE4]'
                        : 'text-[#6E6C66] dark:text-[#9D9A93]'
                    }`}
                  >
                    {c.strokeColor}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaletteTarget('fill')}
                    className={`py-1 rounded-md cursor-pointer ${
                      paletteTarget === 'fill'
                        ? 'bg-white dark:bg-[#232421] font-medium text-[#1E1F1C] dark:text-[#ECEAE4]'
                        : 'text-[#6E6C66] dark:text-[#9D9A93]'
                    }`}
                  >
                    {c.fillColor}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaletteTarget('text')}
                    className={`py-1 rounded-md cursor-pointer ${
                      paletteTarget === 'text'
                        ? 'bg-white dark:bg-[#232421] font-medium text-[#1E1F1C] dark:text-[#ECEAE4]'
                        : 'text-[#6E6C66] dark:text-[#9D9A93]'
                    }`}
                  >
                    {c.textColorLabel}
                  </button>
                </div>

                <ColorPickerPanel
                  color={
                    paletteTarget === 'stroke'
                      ? strokeColor
                      : paletteTarget === 'fill'
                        ? fillColor
                        : textColorPref
                  }
                  onChangeColor={(hex) => applyColorChoice(hex, paletteTarget)}
                  showOpacity={
                    paletteTarget === 'fill' ||
                    (paletteTarget === 'stroke' &&
                      (isDrawingTool || selectedStrokesList.length > 0))
                  }
                  opacity={paletteTarget === 'fill' ? fillOpacity : drawOpacity}
                  onChangeOpacity={(alpha) => {
                    if (paletteTarget === 'fill') {
                      setFillOpacity(alpha);
                      applyStyleToSelection({ fillOpacity: alpha });
                    } else {
                      updateDrawOpacity(alpha);
                      if (selectedStrokesList.length > 0) {
                        applyStyleToSelection({ opacity: alpha });
                      }
                    }
                  }}
                  savedColors={savedCustomColors}
                  onSaveCustomColor={(hex) =>
                    setSavedCustomColors(saveCustomColor(hex))
                  }
                  onRemoveCustomColor={(hex) =>
                    setSavedCustomColors(removeCustomColor(hex))
                  }
                />

                {selectedImageForExtract && (
                  <div className="pt-2 border-t border-[#1E1F1C]/10 dark:border-white/10 space-y-2">
                    <button
                      type="button"
                      disabled={extractingPalette}
                      onClick={() => void handleExtractPaletteFromSelectedImage()}
                      className="w-full flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#EBF2EF] dark:bg-[#22352E] text-[#2F5E4E] dark:text-[#78C4A8] font-medium text-[11px] cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>
                        {extractingPalette ? c.extractingPalette : c.extractPaletteBtn}
                      </span>
                    </button>
                    {extractedColors.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {extractedColors.map((hex) => (
                          <button
                            key={hex}
                            type="button"
                            onClick={() => {
                              setSavedCustomColors(saveCustomColor(hex));
                              applyColorChoice(hex, paletteTarget);
                            }}
                            style={{ backgroundColor: hex }}
                            title={hex}
                            className="w-6 h-6 rounded-full border border-black/20 cursor-pointer"
                          />
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          <select
            value={strokeSize}
            onChange={(e) => {
              const val = Number(e.target.value);
              updateStrokeSize(val);
              applyStyleToSelection({ strokeWidth: val });
            }}
            aria-label={c.strokeSize}
            className="px-1.5 py-1 rounded bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4]"
          >
            {[1, 2, 3, 5, 8, 12, 18, 24].map((sz) => (
              <option key={sz} value={sz}>
                {sz}px
              </option>
            ))}
          </select>

          {isDrawingTool && (
            <label className="flex items-center gap-1.5 px-1.5 py-0.5 rounded bg-white/70 dark:bg-[#232421] border border-[#1E1F1C]/10 dark:border-white/12">
              <span className="text-[11px] text-[#5D5B55] dark:text-[#A8A49B]">
                {c.drawOpacityLabel}
              </span>
              <input
                type="range"
                min={10}
                max={100}
                step={5}
                value={Math.round(drawOpacity * 100)}
                onChange={(e) => updateDrawOpacity(Number(e.target.value) / 100)}
                aria-label={c.drawOpacityLabel}
                className="w-16 accent-[#2F5E4E] cursor-pointer"
              />
              <span className="text-[10.5px] font-tabular w-7 text-right text-[#1E1F1C] dark:text-[#ECEAE4]">
                {Math.round(drawOpacity * 100)}%
              </span>
            </label>
          )}

          <select
            value={fontSize}
            onChange={(e) => {
              const val = Number(e.target.value);
              setFontSize(val);
              applyStyleToSelection({ fontSize: val });
            }}
            aria-label={c.fontSize}
            className="px-1.5 py-1 rounded bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4]"
          >
            {[12, 14, 18, 24, 32].map((fs) => (
              <option key={fs} value={fs}>
                {fs}pt
              </option>
            ))}
          </select>

          <div className="flex items-center rounded bg-white dark:bg-[#232421] border border-[#1E1F1C]/12 dark:border-white/15 overflow-hidden">
            {(
              [
                ['left', AlignLeft, c.alignLeft],
                ['center', AlignCenter, c.alignCenter],
                ['right', AlignRight, c.alignRight],
              ] as const
            ).map(([al, Icon, lbl]) => (
              <button
                key={al}
                type="button"
                onClick={() => {
                  setTextAlign(al);
                  applyStyleToSelection({ textAlign: al });
                }}
                title={lbl}
                aria-label={lbl}
                className={`p-1 cursor-pointer ${
                  textAlign === al
                    ? 'bg-[#EBF2EF] dark:bg-[#22352E] text-[#2F5E4E] dark:text-[#78C4A8]'
                    : 'text-[#5D5B55] dark:text-[#9D9A93]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Contextual Selection, Layering & Image/Frame Bar */}
      {hasSelection && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 sm:px-4 py-1.5 bg-[#EBF2EF] dark:bg-[#22352E] border-b border-[#2F5E4E]/20 text-xs shrink-0">
          <span className="font-medium text-[#1E1F1C] dark:text-[#ECEAE4] font-tabular">
            {c.selectedCount(totalSelectedCount)}
          </span>
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() =>
                handlePasteSelection({
                  elements: selectedElementsList,
                  strokes: selectedStrokesList,
                })
              }
              title={c.duplicateSelected}
              className="px-2 py-1 rounded bg-white/85 dark:bg-[#1C1D1B] text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-white cursor-pointer"
            >
              {c.duplicateSelected}
            </button>
            <button
              type="button"
              onClick={handleCopySelected}
              title={c.copySelected}
              className="px-2 py-1 rounded bg-white/85 dark:bg-[#1C1D1B] text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-white cursor-pointer"
            >
              {c.copySelected}
            </button>
            {(clipboardData.elements.length > 0 || clipboardData.strokes.length > 0) && (
              <button
                type="button"
                onClick={() => handlePasteSelection()}
                className="flex items-center gap-1 px-2 py-1 rounded bg-white/85 dark:bg-[#1C1D1B] cursor-pointer"
              >
                <ClipboardPaste className="w-3 h-3" />
                <span>{c.paste}</span>
              </button>
            )}

            {/* Lock / Unlock */}
            <button
              type="button"
              onClick={() => handleToggleLockSelected(!allSelectedLocked)}
              title={allSelectedLocked ? c.unlockSelected : c.lockSelected}
              className={`flex items-center gap-1 px-2 py-1 rounded cursor-pointer ${
                anySelectedLocked
                  ? 'bg-amber-600 text-white'
                  : 'bg-white/85 dark:bg-[#1C1D1B] text-[#1E1F1C] dark:text-[#ECEAE4]'
              }`}
            >
              {allSelectedLocked ? (
                <Unlock className="w-3.5 h-3.5" />
              ) : (
                <Lock className="w-3.5 h-3.5" />
              )}
              <span className="hidden sm:inline">
                {allSelectedLocked ? c.unlockSelected : c.lockSelected}
              </span>
            </button>

            {/* Group / Ungroup across Elements & Strokes */}
            {selectedElementIds.length + selectedStrokeIds.length >= 2 && (
              <button
                type="button"
                onClick={() => handleGroupSelected(true)}
                title={c.groupSelected}
                className="p-1.5 rounded bg-white/85 dark:bg-[#1C1D1B] cursor-pointer"
              >
                <Group className="w-3.5 h-3.5" />
              </button>
            )}
            {anySelectedGrouped && (
              <button
                type="button"
                onClick={() => handleGroupSelected(false)}
                title={c.ungroupSelected}
                className="p-1.5 rounded bg-white/85 dark:bg-[#1C1D1B] cursor-pointer"
              >
                <Ungroup className="w-3.5 h-3.5" />
              </button>
            )}

            {selectedElementIds.length >= 2 && (
              <div className="hidden lg:flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => handleAlignSelected('left')}
                  title={c.alignLeftEdge}
                  className="p-1.5 rounded bg-white/85 dark:bg-[#1C1D1B] cursor-pointer"
                >
                  <AlignStartVertical className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleAlignSelected('centerH')}
                  title={c.alignCenterH}
                  className="p-1.5 rounded bg-white/85 dark:bg-[#1C1D1B] cursor-pointer"
                >
                  <AlignHorizontalJustifyCenter className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleAlignSelected('top')}
                  title={c.alignTopEdge}
                  className="p-1.5 rounded bg-white/85 dark:bg-[#1C1D1B] cursor-pointer"
                >
                  <AlignStartHorizontal className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleAlignSelected('centerV')}
                  title={c.alignCenterV}
                  className="p-1.5 rounded bg-white/85 dark:bg-[#1C1D1B] cursor-pointer"
                >
                  <AlignVerticalJustifyCenter className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* 4-Way Layer Ordering */}
            <div className="flex items-center rounded bg-white/85 dark:bg-[#1C1D1B] overflow-hidden">
              <button
                type="button"
                onClick={() => handleReorderLayer('front')}
                title={c.bringToFront}
                aria-label={c.bringToFront}
                className="p-1.5 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              >
                <ArrowUpToLine className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => handleReorderLayer('forward')}
                title={c.bringForward}
                aria-label={c.bringForward}
                className="p-1.5 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer border-l border-black/8 dark:border-white/10"
              >
                <ArrowUp className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => handleReorderLayer('backward')}
                title={c.sendBackward}
                aria-label={c.sendBackward}
                className="p-1.5 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer border-l border-black/8 dark:border-white/10"
              >
                <ArrowDown className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => handleReorderLayer('back')}
                title={c.sendToBack}
                aria-label={c.sendToBack}
                className="p-1.5 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer border-l border-black/8 dark:border-white/10"
              >
                <ArrowDownToLine className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Shape Style Mode & Fill Opacity when closed shapes are selected */}
            {hasClosedShapeSelected && (
              <>
                <div className="flex items-center rounded bg-white/85 dark:bg-[#1C1D1B] overflow-hidden">
                  {(
                    ['filled_outline', 'filled', 'outline'] as CreativeCanvasShapeStyleMode[]
                  ).map((modeKey, idx) => {
                    const currentMode =
                      selectedUnlockedShapes[0]?.shapeStyleMode ?? shapeStyleMode;
                    return (
                      <button
                        key={modeKey}
                        type="button"
                        onClick={() => {
                          setShapeStyleMode(modeKey);
                          applyStyleToSelection({ shapeStyleMode: modeKey });
                        }}
                        className={`px-2 py-1 text-[11px] cursor-pointer ${
                          idx > 0
                            ? 'border-l border-black/8 dark:border-white/10'
                            : ''
                        } ${
                          currentMode === modeKey
                            ? 'bg-[#2F5E4E] text-white font-medium'
                            : 'text-[#4F4D47] dark:text-[#C2BEB5] hover:bg-black/5 dark:hover:bg-white/10'
                        }`}
                      >
                        {c.shapeStyleModes[modeKey]}
                      </button>
                    );
                  })}
                </div>

                <label className="hidden sm:flex items-center gap-1 px-2 py-0.5 rounded bg-white/85 dark:bg-[#1C1D1B]">
                  <span className="text-[11px] text-[#5D5B55] dark:text-[#A8A49B]">
                    {c.fillOpacityLabel}
                  </span>
                  <input
                    type="range"
                    min={10}
                    max={100}
                    step={5}
                    value={Math.round(
                      (selectedUnlockedShapes[0]?.fillOpacity ?? fillOpacity) * 100
                    )}
                    onChange={(e) => {
                      const nextAlpha = Number(e.target.value) / 100;
                      setFillOpacity(nextAlpha);
                      applyStyleToSelection({ fillOpacity: nextAlpha });
                    }}
                    aria-label={c.fillOpacityLabel}
                    className="w-14 accent-[#2F5E4E] cursor-pointer"
                  />
                </label>
              </>
            )}

            {/* Opacity Slider for Selected Elements / Strokes */}
            {!allSelectedLocked && (
              <label className="hidden sm:flex items-center gap-1 px-2 py-0.5 rounded bg-white/85 dark:bg-[#1C1D1B]">
                <span className="text-[11px] text-[#5D5B55] dark:text-[#A8A49B]">
                  {c.opacityLabel}
                </span>
                <input
                  type="range"
                  min={10}
                  max={100}
                  step={5}
                  value={Math.round(
                    ((singleSelectedEl?.opacity ??
                      selectedStrokesList[0]?.opacity ??
                      1) *
                      100)
                  )}
                  onChange={(e) =>
                    applyStyleToSelection({ opacity: Number(e.target.value) / 100 })
                  }
                  aria-label={c.opacityLabel}
                  className="w-14 accent-[#2F5E4E] cursor-pointer"
                />
              </label>
            )}

            {/* Image Editing Tools when an Image Element is selected & unlocked */}
            {singleSelectedEl && singleSelectedEl.kind === 'image' && !singleSelectedEl.locked && (
              <>
                <button
                  type="button"
                  onClick={() => setCropTargetId(singleSelectedEl.id)}
                  title={c.cropImage}
                  className="flex items-center gap-1 px-2 py-1 rounded bg-white/85 dark:bg-[#1C1D1B] text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-white cursor-pointer"
                >
                  <Crop className="w-3.5 h-3.5" />
                  <span className="hidden md:inline">{c.cropImage}</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    applyStyleToSelection({ flipX: !singleSelectedEl.flipX })
                  }
                  title={c.flipH}
                  aria-label={c.flipH}
                  className={`p-1.5 rounded cursor-pointer ${
                    singleSelectedEl.flipX
                      ? 'bg-[#2F5E4E] text-white'
                      : 'bg-white/85 dark:bg-[#1C1D1B]'
                  }`}
                >
                  <FlipHorizontal2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    applyStyleToSelection({ flipY: !singleSelectedEl.flipY })
                  }
                  title={c.flipV}
                  aria-label={c.flipV}
                  className={`p-1.5 rounded cursor-pointer ${
                    singleSelectedEl.flipY
                      ? 'bg-[#2F5E4E] text-white'
                      : 'bg-white/85 dark:bg-[#1C1D1B]'
                  }`}
                >
                  <FlipVertical2 className="w-3.5 h-3.5" />
                </button>
                <select
                  value={singleSelectedEl.imageMask ?? 'rectangle'}
                  onChange={(e) =>
                    applyStyleToSelection({
                      imageMask: e.target.value as CreativeCanvasImageMask,
                    })
                  }
                  aria-label={c.imageMaskLabel}
                  title={c.imageMaskLabel}
                  className="px-1.5 py-1 rounded bg-white/85 dark:bg-[#1C1D1B] text-[#1E1F1C] dark:text-[#ECEAE4] cursor-pointer"
                >
                  <option value="rectangle">{c.masks.rectangle}</option>
                  <option value="rounded_rect">{c.masks.rounded_rect}</option>
                  <option value="circle">{c.masks.circle}</option>
                </select>
                <button
                  type="button"
                  onClick={() => {
                    setReplaceTargetId(singleSelectedEl.id);
                    replaceImageInputRef.current?.click();
                  }}
                  title={c.replaceImage}
                  className="flex items-center gap-1 px-2 py-1 rounded bg-white/85 dark:bg-[#1C1D1B] text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-white cursor-pointer"
                >
                  <ImagePlus className="w-3.5 h-3.5" />
                  <span className="hidden lg:inline">{c.replaceImage}</span>
                </button>
              </>
            )}

            {/* Quick Export Frame Action when a Frame is selected */}
            {singleSelectedEl && singleSelectedEl.kind === 'frame' && (
              <button
                type="button"
                onClick={() =>
                  setExportModalState({ open: true, initialArea: 'selected_frame' })
                }
                title={c.exportThisFrame}
                className="flex items-center gap-1 px-2 py-1 rounded bg-[#2F5E4E] text-white hover:bg-[#264D40] cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{c.exportThisFrame}</span>
              </button>
            )}

            {hasLinkedSelection && (
              <button
                type="button"
                onClick={() =>
                  selectedElementIds.forEach((id) => handleDetachLinkedToCopy(id))
                }
                className="px-2 py-1 rounded bg-white/85 dark:bg-[#1C1D1B] text-[#2F5E4E] dark:text-[#78C4A8] cursor-pointer"
              >
                {c.detachToCopyBtn}
              </button>
            )}

            {!allSelectedLocked && (
              <button
                type="button"
                onClick={handleDeleteSelected}
                title={c.deleteSelected}
                className="flex items-center gap-1 px-2 py-1 rounded bg-white dark:bg-[#1C1D1B] text-red-700 dark:text-red-400 border border-red-700/20 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{c.deleteSelected}</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Status Notice Toast */}
      {statusNotice && (
        <div className="px-4 py-1.5 bg-[#2F5E4E] text-white text-xs text-center shrink-0">
          {statusNotice}
        </div>
      )}

      {/* Infinite Viewport Stage */}
      <div
        ref={stageRef}
        onPointerDown={handleStagePointerDown}
        onPointerMove={handleStagePointerMove}
        onPointerUp={handleStagePointerEnd}
        onPointerCancel={handleStagePointerEnd}
        onWheel={handleStageWheel}
        onContextMenu={(e) => {
          if (tool !== 'select') return;
          e.preventDefault();
          openClampedContextMenu(e.clientX, e.clientY, 'canvas');
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragOver(true);
        }}
        onDragLeave={() => setIsDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragOver(false);
          const dropWorld = screenToCanvas(e.clientX, e.clientY);
          const messyId = e.dataTransfer.getData('application/x-messy-item-id');
          if (messyId) {
            const found = messyById.get(messyId);
            if (found) insertMessySpaceItems([found], 'linked', dropWorld);
            return;
          }
          if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
            void insertUploadedFiles(e.dataTransfer.files, undefined, dropWorld);
          }
        }}
        style={{
          ...backgroundStyle(),
          touchAction: 'none',
          cursor:
            tool === 'pan' || spacePressed
              ? 'grab'
              : tool === 'pen' || tool === 'pencil' || tool === 'highlighter'
                ? 'crosshair'
                : 'default',
        }}
        className="relative flex-1 min-h-0 overflow-hidden"
      >
        {isDragOver && (
          <div className="absolute inset-4 z-40 pointer-events-none rounded-xl border-2 border-dashed border-[#2F5E4E] bg-[#2F5E4E]/10 flex items-center justify-center">
            <span className="px-4 py-2 rounded-lg bg-white dark:bg-[#232421] text-xs font-medium shadow">
              {t.space.dropHint}
            </span>
          </div>
        )}

        {/* Transformed Infinite Layer */}
        <div
          style={{
            transform: `translate(${doc.viewport.x}px, ${doc.viewport.y}px) scale(${doc.viewport.zoom})`,
            transformOrigin: '0 0',
          }}
          className="absolute top-0 left-0 w-0 h-0"
        >
          {/* Connections (ordered by zIndex) */}
          <svg
            className="absolute top-0 left-0 overflow-visible pointer-events-none"
            style={{ zIndex: 2 }}
            width="1"
            height="1"
          >
            <defs>
              <marker
                id="cc-live-arrow"
                viewBox="0 0 10 10"
                refX="8.5"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="currentColor" />
              </marker>
            </defs>

            {allConnections.map((conn) => {
              const { start, end } = resolveConnectionEndpoints(conn, doc.elements);
              const dx = end.x - start.x;
              const pathD =
                conn.kind === 'connector'
                  ? `M ${start.x} ${start.y} C ${start.x + dx * 0.45} ${start.y}, ${end.x - dx * 0.45} ${end.y}, ${end.x} ${end.y}`
                  : `M ${start.x} ${start.y} L ${end.x} ${end.y}`;
              const isSelectedConn = selectedConnectionIds.includes(conn.id);
              const hasArrow = conn.kind === 'arrow' || conn.kind === 'connector';

              return (
                <g
                  key={conn.id}
                  style={{
                    color: conn.color,
                    pointerEvents: tool === 'select' ? 'stroke' : 'none',
                  }}
                  onPointerDown={(e) => {
                    if (tool !== 'select') return;
                    e.stopPropagation();
                    setSelectedConnectionIds([conn.id]);
                    setSelectedElementIds([]);
                    setSelectedStrokeIds([]);
                  }}
                >
                  <path
                    d={pathD}
                    fill="none"
                    stroke="transparent"
                    strokeWidth={14}
                    className="cursor-pointer"
                  />
                  <path
                    d={pathD}
                    fill="none"
                    stroke={
                      isSelectedConn
                        ? isDarkBg
                          ? '#78C4A8'
                          : '#2F5E4E'
                        : conn.color
                    }
                    strokeWidth={isSelectedConn ? conn.strokeWidth + 1.5 : conn.strokeWidth}
                    strokeLinecap="round"
                    markerEnd={hasArrow ? 'url(#cc-live-arrow)' : undefined}
                  />
                </g>
              );
            })}
          </svg>

          {/* Individual Z-Indexed Drawing Strokes (interleaved cleanly with Elements!) */}
          {doc.strokes.map((stroke) => {
            const pathD = buildLiveStrokePath(stroke);
            if (!pathD) return null;
            const isSelStroke = selectedStrokeIds.includes(stroke.id);
            const sw =
              stroke.tool === 'highlighter' ? stroke.width * 2.4 : stroke.width;
            const box = isSelStroke ? getStrokeBounds(stroke) : null;

            return (
              <svg
                key={stroke.id}
                style={{
                  zIndex: stroke.zIndex,
                  pointerEvents: 'none',
                }}
                className="absolute top-0 left-0 overflow-visible"
                width="1"
                height="1"
              >
                {isSelStroke && box && (
                  <rect
                    x={box.minX - 6}
                    y={box.minY - 6}
                    width={Math.max(12, box.maxX - box.minX + 12)}
                    height={Math.max(12, box.maxY - box.minY + 12)}
                    rx={4}
                    fill="none"
                    stroke={
                      stroke.locked
                        ? '#D97706'
                        : isDarkBg
                          ? '#78C4A8'
                          : '#2F5E4E'
                    }
                    strokeWidth={1.5 / Math.max(0.3, doc.viewport.zoom)}
                    strokeDasharray="4 3"
                  />
                )}
                <g
                  style={{
                    pointerEvents: tool === 'select' ? 'stroke' : 'none',
                    cursor:
                      tool === 'select'
                        ? stroke.locked
                          ? 'default'
                          : 'move'
                        : 'inherit',
                  }}
                  onPointerDown={(e) => handleStrokePointerDownMove(e, stroke.id)}
                  onContextMenu={(e) => {
                    if (tool !== 'select') return;
                    e.preventDefault();
                    e.stopPropagation();
                    if (!selectedStrokeIds.includes(stroke.id)) {
                      setSelectedStrokeIds([stroke.id]);
                      setSelectedElementIds([]);
                      setSelectedConnectionIds([]);
                    }
                    openClampedContextMenu(
                      e.clientX,
                      e.clientY,
                      'stroke',
                      stroke.id
                    );
                  }}
                >
                  <path
                    d={pathD}
                    fill="none"
                    stroke="transparent"
                    strokeWidth={Math.max(14, sw + 10)}
                    strokeLinecap="round"
                  />
                  <path
                    d={pathD}
                    fill="none"
                    stroke={stroke.color}
                    strokeWidth={sw}
                    strokeOpacity={stroke.opacity}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </g>
              </svg>
            );
          })}

          {/* Elements */}
          {doc.elements.map((el) => (
            <CanvasElementNode
              key={el.id}
              element={el}
              linkedMessyItem={
                el.linkedCanvasItemId ? messyById.get(el.linkedCanvasItemId) : undefined
              }
              isDarkCanvas={isDarkBg}
              isSelected={selectedElementIds.includes(el.id)}
              zoom={doc.viewport.zoom}
              activeTool={tool}
              onPointerDownMove={handleElementPointerDownMove}
              onPointerDownResize={handleElementPointerDownResize}
              onPointerDownRotate={handleElementPointerDownRotate}
              onUpdateElement={(updated, recordHist) =>
                commitDocUpdate(
                  (prev) => ({
                    ...prev,
                    elements: prev.elements.map((item) =>
                      item.id === updated.id ? updated : item
                    ),
                  }),
                  Boolean(recordHist)
                )
              }
              onDetachLinkedToCopy={handleDetachLinkedToCopy}
              onJumpToMessySource={onJumpToMessyItem}
              onUnlockElement={handleUnlockElement}
              onRequestMobileEdit={(targetEl) => setMobileEditElementId(targetEl.id)}
              onContextMenuOpen={(cx, cy, elementId) => {
                if (!selectedElementIds.includes(elementId)) {
                  const exp = expandGroupSelection(
                    [elementId],
                    [],
                    doc.elements,
                    doc.strokes
                  );
                  setSelectedElementIds(exp.elements);
                  setSelectedStrokeIds(exp.strokes);
                  setSelectedConnectionIds([]);
                }
                openClampedContextMenu(cx, cy, 'element', elementId);
              }}
            />
          ))}

          {/* Selection / Shape Marquee Box */}
          {marquee && (
            <div
              style={{
                left: `${Math.min(marquee.startX, marquee.currentX)}px`,
                top: `${Math.min(marquee.startY, marquee.currentY)}px`,
                width: `${Math.abs(marquee.currentX - marquee.startX)}px`,
                height: `${Math.abs(marquee.currentY - marquee.startY)}px`,
                borderColor: isDarkBg ? '#78C4A8' : '#2F5E4E',
                backgroundColor: isDarkBg
                  ? 'rgba(120, 196, 168, 0.14)'
                  : 'rgba(47, 94, 78, 0.10)',
              }}
              className="absolute pointer-events-none border rounded-xs z-[999]"
            />
          )}
        </div>

        {/* High-Speed Live Ink Overlay Canvas */}
        <canvas
          ref={liveInkCanvasRef}
          className="absolute inset-0 pointer-events-none z-20"
        />

        {/* Empty State Guide */}
        {doc.elements.length === 0 && doc.strokes.length === 0 && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
            <div className="max-w-md rounded-xl bg-white/90 dark:bg-[#232421]/92 border border-[#1E1F1C]/10 dark:border-white/12 p-5 text-center shadow-sm">
              <p className="text-xs sm:text-sm text-[#4F4D47] dark:text-[#C2BEB5] leading-relaxed">
                {c.emptyCanvasHint}
              </p>
            </div>
          </div>
        )}

        {/* Viewport Controls Overlay (Bottom-Left) */}
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="absolute left-3 bottom-3 z-30 flex items-center gap-1 rounded-lg bg-white/95 dark:bg-[#232421]/95 border border-[#1E1F1C]/12 dark:border-white/15 shadow-md px-1.5 py-1 text-xs"
        >
          <button
            type="button"
            onClick={() => handleZoomAt((doc.viewport.zoom || 1) - 0.15)}
            title={t.space.zoomOut}
            aria-label={t.space.zoomOut}
            className="p-1.5 rounded text-[#4F4D47] dark:text-[#C2BEB5] hover:bg-[#EFECE5] dark:hover:bg-white/10 cursor-pointer"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => updateViewport({ x: 40, y: 40, zoom: 1 }, true)}
            title={c.zoomReset}
            className="px-2 py-1 font-tabular text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-[#EFECE5] dark:hover:bg-white/10 rounded cursor-pointer min-w-[48px]"
          >
            {zoomPercent}%
          </button>
          <button
            type="button"
            onClick={() => handleZoomAt((doc.viewport.zoom || 1) + 0.15)}
            title={t.space.zoomIn}
            aria-label={t.space.zoomIn}
            className="p-1.5 rounded text-[#4F4D47] dark:text-[#C2BEB5] hover:bg-[#EFECE5] dark:hover:bg-white/10 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
          <div className="h-4 w-px bg-[#1E1F1C]/12 dark:bg-white/15 mx-0.5" />
          <button
            type="button"
            onClick={handleFitToContent}
            title={c.fitToContent}
            aria-label={c.fitToContent}
            className="p-1.5 rounded text-[#4F4D47] dark:text-[#C2BEB5] hover:bg-[#EFECE5] dark:hover:bg-white/10 cursor-pointer"
          >
            <Focus className="w-3.5 h-3.5" />
          </button>
          {hasSelection && (
            <button
              type="button"
              onClick={handleZoomToSelection}
              title={c.zoomToSelection}
              aria-label={c.zoomToSelection}
              className="p-1.5 rounded text-[#2F5E4E] dark:text-[#78C4A8] hover:bg-[#EFECE5] dark:hover:bg-white/10 cursor-pointer"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          )}
          {previousViewports.length > 0 && (
            <button
              type="button"
              onClick={handleReturnPreviousView}
              title={c.previousView}
              aria-label={c.previousView}
              className="p-1.5 rounded text-[#2F5E4E] dark:text-[#78C4A8] hover:bg-[#EFECE5] dark:hover:bg-white/10 cursor-pointer"
            >
              <History className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Collapsible Minimap (Bottom-Right) */}
        <div className="absolute right-3 bottom-3 z-30">
          <CanvasMinimap
            elements={doc.elements}
            strokes={doc.strokes}
            connections={doc.connections}
            viewport={doc.viewport}
            stageSize={{
              width: stageBounds?.width ?? 1200,
              height: stageBounds?.height ?? 760,
            }}
            collapsed={minimapCollapsed}
            onToggleCollapse={() => setMinimapCollapsed((v) => !v)}
            onPanToWorldPoint={handleMinimapPan}
          />
        </div>
      </div>

      {/* Desktop Right-Click Context Menu (md+) */}
      {contextMenu && (
        <div
          style={{ left: `${contextMenu.x}px`, top: `${contextMenu.y}px` }}
          onPointerDown={(e) => e.stopPropagation()}
          className="hidden md:block fixed z-[120] w-52 rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/15 dark:border-white/15 shadow-2xl py-1.5 text-xs text-[#1E1F1C] dark:text-[#ECEAE4]"
        >
          {hasSelection ? (
            <>
              <button
                type="button"
                onClick={() => {
                  handleCopySelected();
                  setContextMenu(null);
                }}
                className="w-full flex items-center justify-between px-3 py-2 hover:bg-[#EFECE5] dark:hover:bg-white/10 cursor-pointer"
              >
                <span>{c.copySelected}</span>
                <Copy className="w-3.5 h-3.5 opacity-65" />
              </button>
              <button
                type="button"
                onClick={() => {
                  handlePasteSelection({
                    elements: selectedElementsList,
                    strokes: selectedStrokesList,
                  });
                  setContextMenu(null);
                }}
                className="w-full flex items-center justify-between px-3 py-2 hover:bg-[#EFECE5] dark:hover:bg-white/10 cursor-pointer"
              >
                <span>{c.duplicateSelected}</span>
                <ClipboardPaste className="w-3.5 h-3.5 opacity-65" />
              </button>
              <button
                type="button"
                onClick={() => {
                  handleToggleLockSelected(!allSelectedLocked);
                  setContextMenu(null);
                }}
                className="w-full flex items-center justify-between px-3 py-2 hover:bg-[#EFECE5] dark:hover:bg-white/10 cursor-pointer"
              >
                <span>{allSelectedLocked ? c.unlockSelected : c.lockSelected}</span>
                {allSelectedLocked ? (
                  <Unlock className="w-3.5 h-3.5 opacity-65" />
                ) : (
                  <Lock className="w-3.5 h-3.5 opacity-65" />
                )}
              </button>
              {selectedElementIds.length + selectedStrokeIds.length >= 2 && (
                <button
                  type="button"
                  onClick={() => {
                    handleGroupSelected(true);
                    setContextMenu(null);
                  }}
                  className="w-full flex items-center justify-between px-3 py-2 hover:bg-[#EFECE5] dark:hover:bg-white/10 cursor-pointer"
                >
                  <span>{c.groupSelected}</span>
                  <Group className="w-3.5 h-3.5 opacity-65" />
                </button>
              )}
              {anySelectedGrouped && (
                <button
                  type="button"
                  onClick={() => {
                    handleGroupSelected(false);
                    setContextMenu(null);
                  }}
                  className="w-full flex items-center justify-between px-3 py-2 hover:bg-[#EFECE5] dark:hover:bg-white/10 cursor-pointer"
                >
                  <span>{c.ungroupSelected}</span>
                  <Ungroup className="w-3.5 h-3.5 opacity-65" />
                </button>
              )}
              <div className="my-1 border-t border-[#1E1F1C]/10 dark:border-white/10" />
              <button
                type="button"
                onClick={() => {
                  handleReorderLayer('front');
                  setContextMenu(null);
                }}
                className="w-full flex items-center justify-between px-3 py-2 hover:bg-[#EFECE5] dark:hover:bg-white/10 cursor-pointer"
              >
                <span>{c.bringToFront}</span>
                <ArrowUpToLine className="w-3.5 h-3.5 opacity-65" />
              </button>
              <button
                type="button"
                onClick={() => {
                  handleReorderLayer('forward');
                  setContextMenu(null);
                }}
                className="w-full flex items-center justify-between px-3 py-2 hover:bg-[#EFECE5] dark:hover:bg-white/10 cursor-pointer"
              >
                <span>{c.bringForward}</span>
                <ArrowUp className="w-3.5 h-3.5 opacity-65" />
              </button>
              <button
                type="button"
                onClick={() => {
                  handleReorderLayer('backward');
                  setContextMenu(null);
                }}
                className="w-full flex items-center justify-between px-3 py-2 hover:bg-[#EFECE5] dark:hover:bg-white/10 cursor-pointer"
              >
                <span>{c.sendBackward}</span>
                <ArrowDown className="w-3.5 h-3.5 opacity-65" />
              </button>
              <button
                type="button"
                onClick={() => {
                  handleReorderLayer('back');
                  setContextMenu(null);
                }}
                className="w-full flex items-center justify-between px-3 py-2 hover:bg-[#EFECE5] dark:hover:bg-white/10 cursor-pointer"
              >
                <span>{c.sendToBack}</span>
                <ArrowDownToLine className="w-3.5 h-3.5 opacity-65" />
              </button>
              <div className="my-1 border-t border-[#1E1F1C]/10 dark:border-white/10" />
              <button
                type="button"
                onClick={() => {
                  handleZoomToSelection();
                  setContextMenu(null);
                }}
                className="w-full flex items-center justify-between px-3 py-2 hover:bg-[#EFECE5] dark:hover:bg-white/10 cursor-pointer"
              >
                <span>{c.zoomToSelection}</span>
                <Maximize2 className="w-3.5 h-3.5 opacity-65" />
              </button>
              {singleSelectedEl && !singleSelectedEl.locked && (
                <button
                  type="button"
                  onClick={() => {
                    setRenameTarget({
                      id: singleSelectedEl.id,
                      value: singleSelectedEl.title || '',
                    });
                    setContextMenu(null);
                  }}
                  className="w-full flex items-center justify-between px-3 py-2 hover:bg-[#EFECE5] dark:hover:bg-white/10 cursor-pointer"
                >
                  <span>{c.renameObject}</span>
                  <Pencil className="w-3.5 h-3.5 opacity-65" />
                </button>
              )}
              {singleSelectedEl?.kind === 'frame' && (
                <button
                  type="button"
                  onClick={() => {
                    setContextMenu(null);
                    setExportModalState({ open: true, initialArea: 'selected_frame' });
                  }}
                  className="w-full flex items-center justify-between px-3 py-2 text-[#2F5E4E] dark:text-[#78C4A8] font-medium hover:bg-[#EFECE5] dark:hover:bg-white/10 cursor-pointer"
                >
                  <span>{c.exportThisFrame}</span>
                  <Download className="w-3.5 h-3.5" />
                </button>
              )}
              {!allSelectedLocked && (
                <button
                  type="button"
                  onClick={() => {
                    handleDeleteSelected();
                    setContextMenu(null);
                  }}
                  className="w-full flex items-center justify-between px-3 py-2 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                >
                  <span>{c.deleteSelected}</span>
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </>
          ) : (
            <>
              {(clipboardData.elements.length > 0 ||
                clipboardData.strokes.length > 0) && (
                <button
                  type="button"
                  onClick={() => {
                    handlePasteSelection();
                    setContextMenu(null);
                  }}
                  className="w-full flex items-center justify-between px-3 py-2 hover:bg-[#EFECE5] dark:hover:bg-white/10 cursor-pointer"
                >
                  <span>{c.paste}</span>
                  <ClipboardPaste className="w-3.5 h-3.5 opacity-65" />
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  handleSelectAll();
                  setContextMenu(null);
                }}
                className="w-full flex items-center justify-between px-3 py-2 hover:bg-[#EFECE5] dark:hover:bg-white/10 cursor-pointer"
              >
                <span>{c.selectAll}</span>
                <MousePointer2 className="w-3.5 h-3.5 opacity-65" />
              </button>
              <button
                type="button"
                onClick={() => {
                  handleFitToContent();
                  setContextMenu(null);
                }}
                className="w-full flex items-center justify-between px-3 py-2 hover:bg-[#EFECE5] dark:hover:bg-white/10 cursor-pointer"
              >
                <span>{c.fitToContent}</span>
                <Focus className="w-3.5 h-3.5 opacity-65" />
              </button>
            </>
          )}
        </div>
      )}

      {/* Mobile Touch Long-Press / Context Action Sheet (< md) */}
      {contextMenu && (
        <div
          className="md:hidden fixed inset-0 z-[125] bg-black/45 flex flex-col justify-end"
          onClick={() => setContextMenu(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-h-[78dvh] overflow-y-auto rounded-t-3xl bg-[#FAF9F5] dark:bg-[#1E201D] border-t border-[#1E1F1C]/12 dark:border-white/15 px-4 pt-2.5 pb-7 space-y-2 text-[#1E1F1C] dark:text-[#ECEAE4]"
          >
            <div className="mx-auto w-10 h-1 rounded-full bg-[#1E1F1C]/20 dark:bg-white/25 mb-1" />
            {hasSelection ? (
              <div className="flex flex-col gap-0.5">
                {singleSelectedEl &&
                  !singleSelectedEl.locked &&
                  (singleSelectedEl.kind === 'sticky_note' ||
                    singleSelectedEl.kind === 'text_box' ||
                    singleSelectedEl.kind === 'shape' ||
                    singleSelectedEl.kind === 'frame') && (
                    <button
                      type="button"
                      onClick={() => {
                        setMobileEditElementId(singleSelectedEl.id);
                        setContextMenu(null);
                      }}
                      className="min-h-[48px] px-3 flex items-center justify-between rounded-xl text-[15px] font-semibold text-[#2F5E4E] dark:text-[#78C4A8] active:bg-[#2F5E4E]/10 cursor-pointer"
                    >
                      <span>{c.editElement}</span>
                      <Pencil className="w-4 h-4" />
                    </button>
                  )}
                <button
                  type="button"
                  onClick={() => {
                    handleCopySelected();
                    setContextMenu(null);
                  }}
                  className="min-h-[46px] px-3 flex items-center justify-between rounded-xl text-[15px] active:bg-[#EFECE5] dark:active:bg-white/10 cursor-pointer"
                >
                  <span>{c.copySelected}</span>
                  <Copy className="w-4 h-4 opacity-70" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    handlePasteSelection({
                      elements: selectedElementsList,
                      strokes: selectedStrokesList,
                    });
                    setContextMenu(null);
                  }}
                  className="min-h-[46px] px-3 flex items-center justify-between rounded-xl text-[15px] active:bg-[#EFECE5] dark:active:bg-white/10 cursor-pointer"
                >
                  <span>{c.duplicateSelected}</span>
                  <ClipboardPaste className="w-4 h-4 opacity-70" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    handleToggleLockSelected(!allSelectedLocked);
                    setContextMenu(null);
                  }}
                  className="min-h-[46px] px-3 flex items-center justify-between rounded-xl text-[15px] active:bg-[#EFECE5] dark:active:bg-white/10 cursor-pointer"
                >
                  <span>{allSelectedLocked ? c.unlockSelected : c.lockSelected}</span>
                  {allSelectedLocked ? (
                    <Unlock className="w-4 h-4 opacity-70" />
                  ) : (
                    <Lock className="w-4 h-4 opacity-70" />
                  )}
                </button>
                {selectedElementIds.length + selectedStrokeIds.length >= 2 && (
                  <button
                    type="button"
                    onClick={() => {
                      handleGroupSelected(true);
                      setContextMenu(null);
                    }}
                    className="min-h-[46px] px-3 flex items-center justify-between rounded-xl text-[15px] active:bg-[#EFECE5] dark:active:bg-white/10 cursor-pointer"
                  >
                    <span>{c.groupSelected}</span>
                    <Group className="w-4 h-4 opacity-70" />
                  </button>
                )}
                {anySelectedGrouped && (
                  <button
                    type="button"
                    onClick={() => {
                      handleGroupSelected(false);
                      setContextMenu(null);
                    }}
                    className="min-h-[46px] px-3 flex items-center justify-between rounded-xl text-[15px] active:bg-[#EFECE5] dark:active:bg-white/10 cursor-pointer"
                  >
                    <span>{c.ungroupSelected}</span>
                    <Ungroup className="w-4 h-4 opacity-70" />
                  </button>
                )}
                <div className="my-1 border-t border-[#1E1F1C]/10 dark:border-white/10" />
                <button
                  type="button"
                  onClick={() => {
                    handleReorderLayer('front');
                    setContextMenu(null);
                  }}
                  className="min-h-[46px] px-3 flex items-center justify-between rounded-xl text-[15px] active:bg-[#EFECE5] dark:active:bg-white/10 cursor-pointer"
                >
                  <span>{c.bringToFront}</span>
                  <ArrowUpToLine className="w-4 h-4 opacity-70" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    handleReorderLayer('back');
                    setContextMenu(null);
                  }}
                  className="min-h-[46px] px-3 flex items-center justify-between rounded-xl text-[15px] active:bg-[#EFECE5] dark:active:bg-white/10 cursor-pointer"
                >
                  <span>{c.sendToBack}</span>
                  <ArrowDownToLine className="w-4 h-4 opacity-70" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    handleZoomToSelection();
                    setContextMenu(null);
                  }}
                  className="min-h-[46px] px-3 flex items-center justify-between rounded-xl text-[15px] active:bg-[#EFECE5] dark:active:bg-white/10 cursor-pointer"
                >
                  <span>{c.zoomToSelection}</span>
                  <Maximize2 className="w-4 h-4 opacity-70" />
                </button>
                {!allSelectedLocked && (
                  <button
                    type="button"
                    onClick={() => {
                      handleDeleteSelected();
                      setContextMenu(null);
                    }}
                    className="min-h-[48px] px-3 flex items-center justify-between rounded-xl text-[15px] font-medium text-red-700 dark:text-red-400 active:bg-red-500/10 cursor-pointer"
                  >
                    <span>{c.deleteSelected}</span>
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            ) : (
              <div className="flex flex-col gap-0.5">
                {(clipboardData.elements.length > 0 ||
                  clipboardData.strokes.length > 0) && (
                  <button
                    type="button"
                    onClick={() => {
                      handlePasteSelection();
                      setContextMenu(null);
                    }}
                    className="min-h-[46px] px-3 flex items-center justify-between rounded-xl text-[15px] active:bg-[#EFECE5] dark:active:bg-white/10 cursor-pointer"
                  >
                    <span>{c.paste}</span>
                    <ClipboardPaste className="w-4 h-4 opacity-70" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    handleSelectAll();
                    setContextMenu(null);
                  }}
                  className="min-h-[46px] px-3 flex items-center justify-between rounded-xl text-[15px] active:bg-[#EFECE5] dark:active:bg-white/10 cursor-pointer"
                >
                  <span>{c.selectAll}</span>
                  <MousePointer2 className="w-4 h-4 opacity-70" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    handleFitToContent();
                    setContextMenu(null);
                  }}
                  className="min-h-[46px] px-3 flex items-center justify-between rounded-xl text-[15px] active:bg-[#EFECE5] dark:active:bg-white/10 cursor-pointer"
                >
                  <span>{c.fitToContent}</span>
                  <Focus className="w-4 h-4 opacity-70" />
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Mobile Keyboard-Safe Element Editor (< md) */}
      {mobileEditElementId &&
        (() => {
          const target = doc.elements.find((el) => el.id === mobileEditElementId);
          if (!target) return null;
          return (
            <MobileCanvasElementEditor
              element={target}
              onCommit={(updated) => {
                commitDocUpdate(
                  (prev) => ({
                    ...prev,
                    elements: prev.elements.map((item) =>
                      item.id === updated.id ? updated : item
                    ),
                  }),
                  true
                );
              }}
              onClose={() => setMobileEditElementId(null)}
            />
          );
        })()}

      {/* Lightweight Rename Dialog for Frames / Objects */}
      {renameTarget && (
        <div
          className="fixed inset-0 z-[130] bg-black/40 flex items-center justify-center p-4"
          onClick={() => setRenameTarget(null)}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => {
              e.preventDefault();
              commitDocUpdate((prev) => ({
                ...prev,
                elements: prev.elements.map((el) =>
                  el.id === renameTarget.id
                    ? { ...el, title: renameTarget.value, updatedAt: Date.now() }
                    : el
                ),
              }));
              setRenameTarget(null);
            }}
            className="w-full max-w-sm rounded-xl bg-white dark:bg-[#232421] border border-[#1E1F1C]/15 dark:border-white/15 p-4 space-y-3 shadow-xl"
          >
            <div className="text-sm font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
              {c.renameObject}
            </div>
            <input
              type="text"
              autoFocus
              value={renameTarget.value}
              onChange={(e) =>
                setRenameTarget((prev) =>
                  prev ? { ...prev, value: e.target.value } : null
                )
              }
              className="w-full px-3 py-2 text-xs rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/15 dark:border-white/15 text-[#1E1F1C] dark:text-[#ECEAE4]"
            />
            <div className="flex justify-end gap-2 text-xs">
              <button
                type="button"
                onClick={() => setRenameTarget(null)}
                className="px-3 py-1.5 rounded-lg bg-[#EFECE5] dark:bg-[#2A2C29] cursor-pointer"
              >
                {c.cancel}
              </button>
              <button
                type="submit"
                className="px-3.5 py-1.5 rounded-lg bg-[#2F5E4E] text-white font-medium cursor-pointer"
              >
                {c.confirmDelete}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Mobile Contextual Selection Bar (right above bottom dock when something is selected) */}
      {hasSelection && !contextMenu && !mobileEditElementId && (
        <div className="md:hidden fixed bottom-16 left-1/2 -translate-x-1/2 z-40 flex items-center gap-1 px-1.5 py-1 rounded-2xl bg-[#FAF9F5]/95 dark:bg-[#232421]/95 backdrop-blur-xs border border-[#1E1F1C]/15 dark:border-white/15 shadow-xl">
          {singleSelectedEl &&
            !singleSelectedEl.locked &&
            (singleSelectedEl.kind === 'sticky_note' ||
              singleSelectedEl.kind === 'text_box' ||
              singleSelectedEl.kind === 'shape' ||
              singleSelectedEl.kind === 'frame') && (
              <button
                type="button"
                onClick={() => setMobileEditElementId(singleSelectedEl.id)}
                className="min-h-[44px] px-3.5 flex items-center gap-1.5 rounded-xl bg-[#2F5E4E] text-white text-xs font-semibold cursor-pointer"
              >
                <Pencil className="w-4 h-4" />
                <span>{c.editElement}</span>
              </button>
            )}
          <button
            type="button"
            onClick={() => handleToggleLockSelected(!allSelectedLocked)}
            aria-label={allSelectedLocked ? c.unlockSelected : c.lockSelected}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#1E1F1C] dark:text-[#ECEAE4] active:bg-[#EFECE5] dark:active:bg-white/10 cursor-pointer"
          >
            {allSelectedLocked ? (
              <Unlock className="w-4 h-4" />
            ) : (
              <Lock className="w-4 h-4" />
            )}
          </button>
          {!allSelectedLocked && (
            <button
              type="button"
              onClick={handleDeleteSelected}
              aria-label={c.deleteSelected}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-red-700 dark:text-red-400 active:bg-red-500/12 cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={() =>
              openClampedContextMenu(
                window.innerWidth / 2,
                window.innerHeight / 2,
                singleSelectedEl ? 'element' : 'stroke',
                singleSelectedEl?.id
              )
            }
            aria-label={c.canvasActions}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#1E1F1C] dark:text-[#ECEAE4] active:bg-[#EFECE5] dark:active:bg-white/10 cursor-pointer"
          >
            <MoreHorizontal className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Mobile Bottom Thumb-Zone Dock (< md) */}
      <div className="md:hidden h-14 px-2 bg-[#FAF9F5] dark:bg-[#1C1D1B] border-t border-[#1E1F1C]/10 dark:border-white/10 flex items-center justify-between gap-1 shrink-0">
        {(
          [
            ['select', MousePointer2, c.tools.select],
            ['pan', Hand, c.tools.pan],
            ['pen', PenTool, c.tools.pen],
            ['sticky', StickyNote, c.tools.sticky],
            ['text', TypeIcon, c.tools.text],
          ] as const
        ).map(([id, Icon, lbl]) => (
          <button
            key={id}
            type="button"
            onClick={() => handleSelectTool(id)}
            aria-label={lbl}
            className={`min-w-[44px] min-h-[44px] flex-1 flex items-center justify-center rounded-lg cursor-pointer ${
              tool === id
                ? 'bg-[#2F5E4E] text-white'
                : 'text-[#4F4D47] dark:text-[#C2BEB5]'
            }`}
          >
            <Icon className="w-5 h-5" />
          </button>
        ))}

        <button
          type="button"
          onClick={() => setMobileToolsDrawerOpen(true)}
          aria-label={c.mobileToolsTitle}
          className="min-w-[44px] min-h-[44px] flex-1 flex items-center justify-center rounded-lg text-[#4F4D47] dark:text-[#C2BEB5] cursor-pointer"
        >
          <Layers className="w-5 h-5" />
        </button>

        <button
          type="button"
          onClick={() => setMobileStyleSheetOpen(true)}
          aria-label={c.mobilePropertiesTitle}
          className="min-w-[44px] min-h-[44px] flex-1 flex items-center justify-center rounded-lg text-[#4F4D47] dark:text-[#C2BEB5] cursor-pointer"
        >
          <SlidersHorizontal className="w-5 h-5" />
        </button>
      </div>

      {/* Mobile Tools Bottom Sheet */}
      {mobileToolsDrawerOpen && (
        <div
          className="md:hidden fixed inset-0 z-50 bg-black/40 flex items-end"
          onClick={() => setMobileToolsDrawerOpen(false)}
        >
          <div
            className="w-full rounded-t-2xl bg-white dark:bg-[#232421] p-4 space-y-3 max-h-[75vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">{c.mobileToolsTitle}</h3>
              <button
                type="button"
                onClick={() => setMobileToolsDrawerOpen(false)}
                className="p-2"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2 text-xs">
              {toolItems.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      handleSelectTool(item.id);
                      if (item.id !== 'shape') {
                        setMobileToolsDrawerOpen(false);
                      }
                    }}
                    className={`flex items-center gap-2 px-3 py-2.5 rounded-lg border min-h-[44px] ${
                      tool === item.id
                        ? 'bg-[#2F5E4E] text-white border-[#2F5E4E]'
                        : 'bg-[#FAF9F5] dark:bg-[#171816] border-[#1E1F1C]/10 dark:border-white/12'
                    }`}
                  >
                    {item.id === 'shape' ? (
                      <ShapeIconPreview shapeType={shapeKind} className="w-4 h-4 shrink-0" />
                    ) : (
                      <Icon className="w-4 h-4 shrink-0" />
                    )}
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Mobile Shape Library Picker */}
            <div className="space-y-2 pt-2 border-t border-[#1E1F1C]/10 dark:border-white/10">
              <div className="text-xs font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                {c.shapeLibraryTitle}
              </div>
              {SHAPE_LIBRARY_GROUPS.map((grp) => (
                <div key={grp.category} className="space-y-1">
                  <div className="text-[11px] font-medium text-[#6E6C66] dark:text-[#9D9A93]">
                    {c.shapeGroups[grp.category]}
                  </div>
                  <div className="grid grid-cols-5 gap-1.5">
                    {grp.shapes.map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => {
                          setShapeKind(st);
                          setTool('shape');
                          setMobileToolsDrawerOpen(false);
                        }}
                        title={c.shapes[st]}
                        aria-label={c.shapes[st]}
                        className={`min-h-[44px] flex items-center justify-center rounded-lg border ${
                          tool === 'shape' && shapeKind === st
                            ? 'bg-[#EBF2EF] dark:bg-[#22352E] border-[#2F5E4E] text-[#2F5E4E] dark:text-[#78C4A8]'
                            : 'bg-[#FAF9F5] dark:bg-[#171816] border-[#1E1F1C]/10 dark:border-white/10 text-[#4F4D47] dark:text-[#C2BEB5]'
                        }`}
                      >
                        <ShapeIconPreview shapeType={st} className="w-5 h-5" />
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#1E1F1C]/10 dark:border-white/10 text-xs">
              <button
                type="button"
                onClick={() => {
                  setMobileToolsDrawerOpen(false);
                  setMessyImportOpen(true);
                }}
                className="flex items-center gap-2 px-3 py-2.5 rounded-lg bg-[#EFECE5] dark:bg-[#2A2C29] min-h-[44px]"
              >
                <Link2 className="w-4 h-4" />
                <span className="truncate">{c.importFromMessySpace}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileToolsDrawerOpen(false);
                  imageUploadRef.current?.click();
                }}
                className="flex items-center gap-2 px-3 py-2.5 rounded-lg bg-[#EFECE5] dark:bg-[#2A2C29] min-h-[44px]"
              >
                <ImageIcon className="w-4 h-4" />
                <span className="truncate">{c.uploadImage}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileToolsDrawerOpen(false);
                  fileUploadRef.current?.click();
                }}
                className="flex items-center gap-2 px-3 py-2.5 rounded-lg bg-[#EFECE5] dark:bg-[#2A2C29] min-h-[44px]"
              >
                <FileText className="w-4 h-4" />
                <span className="truncate">{c.uploadFile}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileToolsDrawerOpen(false);
                  jsonImportRef.current?.click();
                }}
                className="flex items-center gap-2 px-3 py-2.5 rounded-lg bg-[#EFECE5] dark:bg-[#2A2C29] min-h-[44px]"
              >
                <Upload className="w-4 h-4" />
                <span className="truncate">{c.importCanvasJson}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  handleToggleArchiveActiveCanvas();
                  setMobileToolsDrawerOpen(false);
                }}
                className="flex items-center gap-2 px-3 py-2.5 rounded-lg bg-[#EFECE5] dark:bg-[#2A2C29] min-h-[44px]"
              >
                {doc.isArchived ? (
                  <ArchiveRestore className="w-4 h-4" />
                ) : (
                  <Archive className="w-4 h-4" />
                )}
                <span className="truncate">
                  {doc.isArchived ? c.unarchiveCanvas : c.archiveCanvas}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  handleDuplicateActiveCanvas();
                  setMobileToolsDrawerOpen(false);
                }}
                className="flex items-center gap-2 px-3 py-2.5 rounded-lg bg-[#EFECE5] dark:bg-[#2A2C29] min-h-[44px]"
              >
                <Copy className="w-4 h-4" />
                <span className="truncate">{c.duplicateCanvas}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmDeleteCanvas(true);
                  setMobileToolsDrawerOpen(false);
                }}
                className="flex items-center gap-2 px-3 py-2.5 rounded-lg bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 min-h-[44px]"
              >
                <Trash2 className="w-4 h-4" />
                <span className="truncate">{c.deleteCanvas}</span>
              </button>
            </div>

            {/* Mobile Optional Element Presets */}
            <div className="space-y-2 pt-2 border-t border-[#1E1F1C]/10 dark:border-white/10">
              <div className="text-xs font-semibold text-[#1E1F1C] dark:text-[#ECEAE4]">
                {c.presetElementsTitle}
              </div>
              <div className="grid grid-cols-1 gap-1.5">
                {ALL_CANVAS_PRESET_KINDS.map((kind) => (
                  <button
                    key={kind}
                    type="button"
                    onClick={() => {
                      handleInsertElementPreset(kind);
                      setMobileToolsDrawerOpen(false);
                    }}
                    className="text-left px-3 py-2 rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/10 dark:border-white/12"
                  >
                    <div className="text-xs font-medium text-[#1E1F1C] dark:text-[#ECEAE4]">
                      {c.presets[kind]}
                    </div>
                    <div className="text-[11px] text-[#6E6C66] dark:text-[#9D9A93]">
                      {c.presetsDesc[kind]}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Style / Background / Palette Bottom Sheet */}
      {mobileStyleSheetOpen && (
        <div
          className="md:hidden fixed inset-0 z-50 bg-black/40 flex items-end"
          onClick={() => setMobileStyleSheetOpen(false)}
        >
          <div
            className="w-full rounded-t-2xl bg-white dark:bg-[#232421] p-4 space-y-4 max-h-[82vh] overflow-y-auto text-xs text-[#1E1F1C] dark:text-[#ECEAE4]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">{c.mobilePropertiesTitle}</h3>
              <button
                type="button"
                onClick={() => setMobileStyleSheetOpen(false)}
                className="p-2"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Canvas Background Surface & Presets */}
            <div className="space-y-2">
              <div className="font-medium">{c.backgroundLabel}</div>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  ['plain_white', 'dotted', 'grid', 'lined', 'transparent'] as CreativeCanvasBackground[]
                ).map((patKey) => (
                  <button
                    key={patKey}
                    type="button"
                    onClick={() =>
                      commitDocUpdate((prev) => ({
                        ...prev,
                        background: patKey,
                        backgroundColor:
                          patKey === 'transparent'
                            ? prev.backgroundColor
                            : prev.backgroundColor ?? bgInfo.baseColor ?? '#FFFFFF',
                      }))
                    }
                    className={`min-h-[40px] px-2 py-1.5 rounded-lg border text-[11px] truncate ${
                      doc.background === patKey
                        ? 'bg-[#EBF2EF] dark:bg-[#22352E] border-[#2F5E4E] text-[#2F5E4E] dark:text-[#78C4A8] font-medium'
                        : 'bg-[#FAF9F5] dark:bg-[#171816] border-[#1E1F1C]/12 dark:border-white/12'
                    }`}
                  >
                    {c.backgrounds[patKey]}
                  </button>
                ))}
              </div>

              <div className="space-y-2 pt-1">
                {CANVAS_BACKGROUND_PRESET_GROUPS.map((group) => (
                  <div key={group.key} className="space-y-1">
                    <div className="text-[10.5px] text-[#6E6C66] dark:text-[#9D9A93]">
                      {c.backgroundGroups[group.key]}
                    </div>
                    <div className="grid grid-cols-5 gap-1.5">
                      {group.colors.map((swatch) => (
                        <button
                          key={swatch.hex}
                          type="button"
                          onClick={() =>
                            commitDocUpdate((prev) => ({
                              ...prev,
                              background:
                                prev.background === 'dotted' ||
                                prev.background === 'grid' ||
                                prev.background === 'lined'
                                  ? prev.background
                                  : 'plain_white',
                              backgroundColor: swatch.hex,
                            }))
                          }
                          style={{ backgroundColor: swatch.hex }}
                          aria-label={swatch.name}
                          className={`h-8 rounded-md border ${
                            !bgInfo.isTransparent &&
                            (bgInfo.baseColor ?? '').toUpperCase() ===
                              swatch.hex.toUpperCase()
                              ? 'ring-2 ring-[#2F5E4E] dark:ring-[#78C4A8] border-[#1E1F1C]'
                              : 'border-black/20 dark:border-white/20'
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Stroke Size & Shape Style Mode */}
            <div className="space-y-2 pt-2 border-t border-[#1E1F1C]/10 dark:border-white/10">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium">{c.strokeSize}</span>
                <select
                  value={strokeSize}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    updateStrokeSize(val);
                    applyStyleToSelection({ strokeWidth: val });
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-[#FAF9F5] dark:bg-[#171816] border border-[#1E1F1C]/12 dark:border-white/15"
                >
                  {[1, 2, 3, 5, 8, 12, 18, 24].map((sz) => (
                    <option key={sz} value={sz}>
                      {sz}px
                    </option>
                  ))}
                </select>
              </div>

              {(tool === 'shape' || hasClosedShapeSelected) && (
                <div className="space-y-1.5">
                  <div className="font-medium">{c.shapeStyleLabel}</div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      ['filled_outline', 'filled', 'outline'] as CreativeCanvasShapeStyleMode[]
                    ).map((modeKey) => (
                      <button
                        key={modeKey}
                        type="button"
                        onClick={() => {
                          setShapeStyleMode(modeKey);
                          applyStyleToSelection({ shapeStyleMode: modeKey });
                        }}
                        className={`min-h-[40px] px-2 py-1.5 rounded-lg border text-[11px] ${
                          shapeStyleMode === modeKey
                            ? 'bg-[#2F5E4E] text-white border-[#2F5E4E] font-medium'
                            : 'bg-[#FAF9F5] dark:bg-[#171816] border-[#1E1F1C]/12 dark:border-white/12'
                        }`}
                      >
                        {c.shapeStyleModes[modeKey]}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Full Spectrum Colour Picker on Mobile */}
            <div className="space-y-2.5 pt-2 border-t border-[#1E1F1C]/10 dark:border-white/10">
              <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-[#EFECE5] dark:bg-[#171816] text-[11px]">
                <button
                  type="button"
                  onClick={() => setPaletteTarget('stroke')}
                  className={`py-1.5 rounded-md ${
                    paletteTarget === 'stroke'
                      ? 'bg-white dark:bg-[#232421] font-medium text-[#1E1F1C] dark:text-[#ECEAE4]'
                      : 'text-[#6E6C66] dark:text-[#9D9A93]'
                  }`}
                >
                  {c.strokeColor}
                </button>
                <button
                  type="button"
                  onClick={() => setPaletteTarget('fill')}
                  className={`py-1.5 rounded-md ${
                    paletteTarget === 'fill'
                      ? 'bg-white dark:bg-[#232421] font-medium text-[#1E1F1C] dark:text-[#ECEAE4]'
                      : 'text-[#6E6C66] dark:text-[#9D9A93]'
                  }`}
                >
                  {c.fillColor}
                </button>
                <button
                  type="button"
                  onClick={() => setPaletteTarget('text')}
                  className={`py-1.5 rounded-md ${
                    paletteTarget === 'text'
                      ? 'bg-white dark:bg-[#232421] font-medium text-[#1E1F1C] dark:text-[#ECEAE4]'
                      : 'text-[#6E6C66] dark:text-[#9D9A93]'
                  }`}
                >
                  {c.textColorLabel}
                </button>
              </div>

              <ColorPickerPanel
                compact
                color={
                  paletteTarget === 'stroke'
                    ? strokeColor
                    : paletteTarget === 'fill'
                      ? fillColor
                      : textColorPref
                }
                onChangeColor={(hex) => applyColorChoice(hex, paletteTarget)}
                showOpacity={paletteTarget !== 'text'}
                opacity={paletteTarget === 'fill' ? fillOpacity : drawOpacity}
                onChangeOpacity={(alpha) => {
                  if (paletteTarget === 'fill') {
                    setFillOpacity(alpha);
                    applyStyleToSelection({ fillOpacity: alpha });
                  } else {
                    updateDrawOpacity(alpha);
                    if (selectedStrokesList.length > 0) {
                      applyStyleToSelection({ opacity: alpha });
                    }
                  }
                }}
                savedColors={savedCustomColors}
                onSaveCustomColor={(hex) =>
                  setSavedCustomColors(saveCustomColor(hex))
                }
                onRemoveCustomColor={(hex) =>
                  setSavedCustomColors(removeCustomColor(hex))
                }
              />
            </div>
          </div>
        </div>
      )}

      {/* Non-destructive Crop Modal */}
      {cropTargetElement && (
        <ImageCropModal
          element={cropTargetElement}
          onClose={() => setCropTargetId(null)}
          onApplyCrop={(nextCrop) => {
            commitDocUpdate((prev) => ({
              ...prev,
              elements: prev.elements.map((el) =>
                el.id === cropTargetElement.id && !el.locked
                  ? { ...el, crop: nextCrop, updatedAt: Date.now() }
                  : el
              ),
            }));
          }}
        />
      )}

      {/* Export Modal */}
      {exportModalState.open && (
        <CreativeCanvasExportModal
          doc={doc}
          messyItems={messyItems}
          viewportSize={{
            width: stageBounds?.width ?? 1200,
            height: stageBounds?.height ?? 800,
          }}
          selectedElementIds={selectedElementIds}
          selectedStrokeIds={selectedStrokeIds}
          selectedConnectionIds={selectedConnectionIds}
          initialArea={exportModalState.initialArea}
          onClose={() => setExportModalState({ open: false })}
        />
      )}

      {/* Messy Space Import Modal */}
      {messyImportOpen && (
        <MessySpaceImportModal
          messyItems={messyItems}
          messySpaces={messySpaces}
          onInsert={(items, mode) => insertMessySpaceItems(items, mode)}
          onClose={() => setMessyImportOpen(false)}
        />
      )}
    </div>
  );
};
