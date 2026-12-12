import {
  CreativeCanvasBackground,
  CreativeCanvasConnection,
  CreativeCanvasDoc,
  CreativeCanvasElement,
  CreativeCanvasStroke,
  CreativePreviewData,
  PersonalTemplateDoc,
  PersonalTemplateScope,
  PreviewCanonKind,
  PreviewTemplateKind,
} from '../types/models';

export const PERSONAL_TEMPLATE_EXPORT_FORMAT = 'messy_inspiration_personal_template_v1';

interface CanvasTemplateElementPayload {
  kind: Exclude<CreativeCanvasElement['kind'], 'linked_material'>;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  zIndex: number;
  locked?: boolean;
  opacity?: number;
  fillOpacity?: number;
  shapeStyleMode?: CreativeCanvasElement['shapeStyleMode'];
  flipX?: boolean;
  flipY?: boolean;
  imageMask?: CreativeCanvasElement['imageMask'];
  title?: string;
  text?: string;
  fontSize?: number;
  textColor?: string;
  backgroundColor?: string;
  borderColor?: string;
  strokeWidth?: number;
  textAlign?: CreativeCanvasElement['textAlign'];
  shapeType?: CreativeCanvasElement['shapeType'];
  url?: string;
  textPreview?: string;
}

interface CanvasTemplatePayload {
  background: CreativeCanvasBackground;
  backgroundColor?: string;
  elements: CanvasTemplateElementPayload[];
  strokes: Array<Omit<CreativeCanvasStroke, 'id' | 'groupId'>>;
  connections: Array<{
    kind: CreativeCanvasConnection['kind'];
    startPoint: { x: number; y: number };
    endPoint: { x: number; y: number };
    color: string;
    strokeWidth: number;
    label?: string;
    zIndex: number;
  }>;
}

interface PreviewTemplatePayload {
  templateKind?: PreviewTemplateKind;
  canonKind?: PreviewCanonKind;
  conceptTitle: string;
  conceptSummary: string;
  fragments: Array<{
    kind: 'character' | 'world' | 'other';
    name: string;
    summary: string;
  }>;
  establishedItems: string[];
  undecidedItems: string[];
  openQuestions: string[];
  customSections: Array<{
    title: string;
    content: string;
  }>;
}

export interface ExportedPersonalTemplateFile {
  format: typeof PERSONAL_TEMPLATE_EXPORT_FORMAT;
  appName: 'Messy Inspiration';
  exportedAt: string;
  template: {
    scope: PersonalTemplateScope;
    title: string;
    description?: string;
    payload: unknown;
  };
}

export function sanitizeCanvasElementForTemplate(
  el: CreativeCanvasElement,
  offsetX = 0,
  offsetY = 0
): CanvasTemplateElementPayload {
  // Convert linked_material to a standalone sticky note and strip binary blobs / source IDs
  const portableKind: Exclude<CreativeCanvasElement['kind'], 'linked_material'> =
    el.kind === 'linked_material'
      ? 'sticky_note'
      : el.kind === 'image' || el.kind === 'file'
        ? 'text_box'
        : el.kind;

  const fallbackText =
    el.kind === 'linked_material' || el.kind === 'image' || el.kind === 'file'
      ? [el.title || el.fileName, el.text || el.textPreview].filter(Boolean).join('\n\n')
      : el.text;

  return {
    kind: portableKind,
    x: Math.round(el.x - offsetX),
    y: Math.round(el.y - offsetY),
    width: Math.round(el.width),
    height: Math.round(el.height),
    rotation: el.rotation || 0,
    zIndex: el.zIndex || 1,
    locked: Boolean(el.locked),
    opacity: el.opacity,
    fillOpacity: el.fillOpacity,
    shapeStyleMode: el.shapeStyleMode,
    flipX: el.flipX,
    flipY: el.flipY,
    imageMask: el.imageMask,
    title: el.title,
    text: fallbackText,
    fontSize: el.fontSize,
    textColor: el.textColor,
    backgroundColor: el.backgroundColor,
    borderColor: el.borderColor,
    strokeWidth: el.strokeWidth,
    textAlign: el.textAlign,
    shapeType: el.shapeType,
    url: el.url,
    textPreview: el.textPreview,
  };
}

export function createCanvasPersonalTemplate(
  title: string,
  doc: CreativeCanvasDoc,
  selectedElementIds?: string[]
): PersonalTemplateDoc {
  const now = Date.now();
  const isSelection = Boolean(selectedElementIds && selectedElementIds.length > 0);
  const scope: PersonalTemplateScope = isSelection
    ? 'creative_canvas_element'
    : 'creative_canvas';

  const chosenElements = isSelection
    ? doc.elements.filter((el) => selectedElementIds!.includes(el.id))
    : doc.elements;

  let minX = 0;
  let minY = 0;
  if (isSelection && chosenElements.length > 0) {
    minX = Math.min(...chosenElements.map((el) => el.x));
    minY = Math.min(...chosenElements.map((el) => el.y));
  }

  const chosenIds = new Set(chosenElements.map((e) => e.id));

  const payload: CanvasTemplatePayload = {
    background: doc.background,
    backgroundColor: doc.backgroundColor,
    elements: chosenElements.map((el) => sanitizeCanvasElementForTemplate(el, minX, minY)),
    strokes: isSelection
      ? []
      : doc.strokes.map((st) => ({
          tool: st.tool,
          color: st.color,
          width: st.width,
          opacity: st.opacity,
          points: st.points.map((pt) => ({ ...pt })),
          zIndex: st.zIndex,
          rotation: st.rotation,
          locked: st.locked,
        })),
    connections: (isSelection
      ? doc.connections.filter(
          (cn) =>
            (!cn.fromElementId || chosenIds.has(cn.fromElementId)) &&
            (!cn.toElementId || chosenIds.has(cn.toElementId))
        )
      : doc.connections
    ).map((cn) => ({
      kind: cn.kind,
      startPoint: {
        x: Math.round(cn.startPoint.x - minX),
        y: Math.round(cn.startPoint.y - minY),
      },
      endPoint: {
        x: Math.round(cn.endPoint.x - minX),
        y: Math.round(cn.endPoint.y - minY),
      },
      color: cn.color,
      strokeWidth: cn.strokeWidth,
      label: cn.label,
      zIndex: cn.zIndex,
    })),
  };

  return {
    id: `ptpl_${now}_${Math.random().toString(36).slice(2, 6)}`,
    scope,
    title: title.trim() || doc.title || 'Canvas Template',
    isPrivateLocal: true,
    payloadJson: JSON.stringify(payload),
    createdAt: now,
    updatedAt: now,
  };
}

export function instantiateCanvasFromPersonalTemplate(
  tpl: PersonalTemplateDoc,
  newTitle?: string
): CreativeCanvasDoc {
  const now = Date.now();
  const parsed = JSON.parse(tpl.payloadJson) as Partial<CanvasTemplatePayload>;
  const idBase = `cc_${now}_${Math.random().toString(36).slice(2, 5)}`;

  const elements: CreativeCanvasElement[] = (parsed.elements ?? []).map((el, idx) => ({
    ...el,
    id: `${idBase}_el_${idx}`,
    rotation: el.rotation || 0,
    zIndex: el.zIndex || idx + 1,
    createdAt: now,
    updatedAt: now,
  }));

  const strokes: CreativeCanvasStroke[] = (parsed.strokes ?? []).map((st, idx) => ({
    ...st,
    id: `${idBase}_st_${idx}`,
    points: (st.points ?? []).map((pt) => ({ ...pt })),
  }));

  const connections: CreativeCanvasConnection[] = (parsed.connections ?? []).map((cn, idx) => ({
    ...cn,
    id: `${idBase}_cn_${idx}`,
  }));

  return {
    id: `ccanvas_${now}_${Math.random().toString(36).slice(2, 6)}`,
    title: newTitle?.trim() || tpl.title,
    background: parsed.background ?? 'plain_white',
    backgroundColor: parsed.backgroundColor,
    viewport: { x: 0, y: 0, zoom: 1 },
    elements,
    strokes,
    connections,
    createdAt: now,
    updatedAt: now,
    origin: 'user',
  };
}

export function instantiateTemplateElementsAtPoint(
  tpl: PersonalTemplateDoc,
  originX: number,
  originY: number,
  startingZIndex: number
): CreativeCanvasElement[] {
  const now = Date.now();
  const parsed = JSON.parse(tpl.payloadJson) as Partial<CanvasTemplatePayload>;
  const rawEls = parsed.elements ?? [];
  if (rawEls.length === 0) return [];
  const minX = Math.min(...rawEls.map((e) => e.x));
  const minY = Math.min(...rawEls.map((e) => e.y));

  return rawEls.map((el, idx) => ({
    ...el,
    id: `cc_tpl_${now}_${idx}_${Math.random().toString(36).slice(2, 5)}`,
    x: Math.round(originX + (el.x - minX)),
    y: Math.round(originY + (el.y - minY)),
    rotation: el.rotation || 0,
    zIndex: startingZIndex + idx,
    createdAt: now,
    updatedAt: now,
  }));
}

export function createPreviewPersonalTemplate(
  title: string,
  preview: CreativePreviewData
): PersonalTemplateDoc {
  const now = Date.now();
  const payload: PreviewTemplatePayload = {
    templateKind: preview.templateKind ?? 'custom',
    canonKind: preview.canonKind ?? 'custom',
    conceptTitle: preview.conceptTitle,
    conceptSummary: preview.conceptSummary,
    fragments: preview.fragments.map((f) => ({
      kind: f.kind,
      name: f.name,
      summary: f.summary,
    })),
    establishedItems: preview.establishedItems.map((it) => it.text),
    undecidedItems: preview.undecidedItems.map((it) => it.text),
    openQuestions: preview.openQuestions.map((it) => it.text),
    customSections: (preview.customSections ?? []).map((sec) => ({
      title: sec.title,
      content: sec.content,
    })),
  };

  return {
    id: `ptpl_${now}_${Math.random().toString(36).slice(2, 6)}`,
    scope: 'creative_preview',
    title: title.trim() || preview.conceptTitle || 'Preview Template',
    isPrivateLocal: true,
    payloadJson: JSON.stringify(payload),
    createdAt: now,
    updatedAt: now,
  };
}

export function instantiatePreviewFromPersonalTemplate(
  tpl: PersonalTemplateDoc,
  titleOverride?: string
): CreativePreviewData {
  const now = Date.now();
  const parsed = JSON.parse(tpl.payloadJson) as Partial<PreviewTemplatePayload>;
  const id = `preview_${now}_${Math.random().toString(36).slice(2, 6)}`;

  return {
    id,
    conceptTitle: titleOverride?.trim() || parsed.conceptTitle || tpl.title,
    conceptSummary: parsed.conceptSummary ?? '',
    fragments: (parsed.fragments ?? []).map((f, idx) => ({
      id: `${id}_frag_${idx}`,
      kind: f.kind,
      name: f.name,
      summary: f.summary,
      origin: 'user',
      relationKind: 'independent',
    })),
    establishedItems: (parsed.establishedItems ?? []).map((txt, idx) => ({
      id: `${id}_est_${idx}`,
      text: txt,
      origin: 'user',
      relationKind: 'independent',
    })),
    undecidedItems: (parsed.undecidedItems ?? []).map((txt, idx) => ({
      id: `${id}_und_${idx}`,
      text: txt,
      origin: 'user',
      relationKind: 'independent',
    })),
    openQuestions: (parsed.openQuestions ?? []).map((txt, idx) => ({
      id: `${id}_q_${idx}`,
      text: txt,
      origin: 'user',
      relationKind: 'independent',
    })),
    customSections: (parsed.customSections ?? []).map((sec, idx) => ({
      id: `${id}_sec_${idx}`,
      title: sec.title,
      content: sec.content,
    })),
    linkedCanvasItemIds: [],
    templateKind: parsed.templateKind ?? 'custom',
    canonKind: parsed.canonKind ?? 'custom',
    createdAt: now,
    updatedAt: now,
    origin: 'user',
  };
}

export function exportPersonalTemplateCleanJson(tpl: PersonalTemplateDoc): string {
  const cleanPayload = JSON.parse(tpl.payloadJson) as Record<string, unknown>;
  // Defensive scrub of any accidental workspace linkage keys
  const serialized = JSON.stringify(cleanPayload, (key, value) => {
    if (
      key === 'spaceId' ||
      key === 'sourceMessyItemId' ||
      key === 'sourcePreviewId' ||
      key === 'sourcePreviewTitle' ||
      key === 'sourceItemId' ||
      key === 'sharedGroupId' ||
      key === 'linkedCanvasItemId' ||
      key === 'linkedCanvasItemIds' ||
      key === 'sourceCopyFromItemId' ||
      key === 'blob' ||
      key === 'blobAssetKey' ||
      key === 'hasBinaryBlob'
    ) {
      return undefined;
    }
    return value;
  });

  const bundle: ExportedPersonalTemplateFile = {
    format: PERSONAL_TEMPLATE_EXPORT_FORMAT,
    appName: 'Messy Inspiration',
    exportedAt: new Date().toISOString(),
    template: {
      scope: tpl.scope,
      title: tpl.title,
      description: tpl.description,
      payload: JSON.parse(serialized),
    },
  };
  return JSON.stringify(bundle, null, 2);
}

export function triggerDownloadPersonalTemplate(tpl: PersonalTemplateDoc): void {
  const json = exportPersonalTemplateCleanJson(tpl);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const safeName = (tpl.title || 'template')
    .replace(/[\\/:*?"<>|]+/g, '_')
    .slice(0, 60);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${safeName}.template.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function parsePersonalTemplateImport(
  file: File,
  allowedScopes?: PersonalTemplateScope[]
): Promise<PersonalTemplateDoc> {
  const raw = await file.text();
  return parsePersonalTemplateImportText(raw, allowedScopes);
}

export function parsePersonalTemplateImportText(
  rawText: string,
  allowedScopes?: PersonalTemplateScope[]
): PersonalTemplateDoc {
  const parsed = JSON.parse(rawText) as Partial<ExportedPersonalTemplateFile> & {
    scope?: PersonalTemplateScope;
    title?: string;
    payloadJson?: string;
    payload?: unknown;
  };

  let scope: PersonalTemplateScope | undefined;
  let title = '';
  let payload: unknown;

  if (parsed.format === PERSONAL_TEMPLATE_EXPORT_FORMAT && parsed.template) {
    scope = parsed.template.scope;
    title = parsed.template.title ?? '';
    payload = parsed.template.payload;
  } else if (parsed.scope && (parsed.payload || parsed.payloadJson)) {
    scope = parsed.scope;
    title = parsed.title ?? '';
    payload = parsed.payload ?? JSON.parse(parsed.payloadJson ?? '{}');
  } else {
    throw new Error('INVALID_TEMPLATE_FORMAT');
  }

  if (
    scope !== 'creative_canvas' &&
    scope !== 'creative_canvas_element' &&
    scope !== 'creative_preview'
  ) {
    throw new Error('INVALID_TEMPLATE_SCOPE');
  }

  if (allowedScopes && !allowedScopes.includes(scope)) {
    throw new Error('UNEXPECTED_TEMPLATE_SCOPE');
  }

  const now = Date.now();
  return {
    id: `ptpl_${now}_${Math.random().toString(36).slice(2, 6)}`,
    scope,
    title: String(title || 'Imported Template').trim(),
    isPrivateLocal: true,
    payloadJson: JSON.stringify(payload ?? {}),
    createdAt: now,
    updatedAt: now,
  };
}
