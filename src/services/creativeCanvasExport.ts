import {
  AppLanguage,
  CanvasItem,
  CreativeCanvasConnection,
  CreativeCanvasDoc,
  CreativeCanvasElement,
  CreativeCanvasExportArea,
  CreativeCanvasExportFormat,
  CreativeCanvasStroke,
  SerializedBlobPayload,
  SerializedCreativeCanvasDoc,
} from '../types/models';
import { getTranslations } from '../i18n/I18nContext';
import { isDarkColor, resolveCanvasBackgroundInfo } from '../utils/canvasColors';
import {
  buildShapePrimitives,
  isOpenStrokeShape,
  resolveShapePaint,
} from '../utils/canvasShapes';

export interface ExportBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CreativeCanvasExportBundle {
  format: 'messy-creative-canvas-v1';
  appName: 'Messy Inspiration';
  exportedAt: string;
  canvas: SerializedCreativeCanvasDoc;
  blobs: Record<string, SerializedBlobPayload>;
}

export interface ExportEstimate {
  bounds: ExportBounds;
  widthPx: number;
  heightPx: number;
  megapixels: number;
  exceedsLargeThreshold: boolean;
  estimatedBytes: number;
}

async function blobToBase64(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToBlob(base64: string, mimeType: string): Blob {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType || 'application/octet-stream' });
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function wrapTextLines(text: string, maxCharsPerLine: number): string[] {
  const safeMax = Math.max(8, Math.floor(maxCharsPerLine));
  const rawLines = text.split(/\r?\n/);
  const out: string[] = [];
  for (const raw of rawLines) {
    if (!raw) {
      out.push('');
      continue;
    }
    let current = '';
    for (const ch of raw) {
      current += ch;
      if (current.length >= safeMax) {
        out.push(current);
        current = '';
      }
    }
    if (current) out.push(current);
  }
  return out;
}

export function resolveConnectionEndpoints(
  conn: CreativeCanvasConnection,
  elements: CreativeCanvasElement[]
): { start: { x: number; y: number }; end: { x: number; y: number } } {
  const fromEl = conn.fromElementId
    ? elements.find((el) => el.id === conn.fromElementId)
    : undefined;
  const toEl = conn.toElementId
    ? elements.find((el) => el.id === conn.toElementId)
    : undefined;

  const centerOf = (el: CreativeCanvasElement) => ({
    x: el.x + el.width / 2,
    y: el.y + el.height / 2,
  });

  const edgePointTowards = (
    el: CreativeCanvasElement,
    target: { x: number; y: number }
  ) => {
    const c = centerOf(el);
    const dx = target.x - c.x;
    const dy = target.y - c.y;
    if (Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01) return c;
    const hw = el.width / 2;
    const hh = el.height / 2;
    const sx = Math.abs(dx) > 0.001 ? hw / Math.abs(dx) : Infinity;
    const sy = Math.abs(dy) > 0.001 ? hh / Math.abs(dy) : Infinity;
    const t = Math.min(sx, sy);
    return { x: c.x + dx * t, y: c.y + dy * t };
  };

  const roughEnd = toEl ? centerOf(toEl) : conn.endPoint;
  const roughStart = fromEl ? centerOf(fromEl) : conn.startPoint;

  return {
    start: fromEl ? edgePointTowards(fromEl, roughEnd) : conn.startPoint,
    end: toEl ? edgePointTowards(toEl, roughStart) : conn.endPoint,
  };
}

export function computeBoundingBox(
  elements: CreativeCanvasElement[],
  strokes: CreativeCanvasStroke[],
  connections: CreativeCanvasConnection[],
  allElementsForConnections: CreativeCanvasElement[],
  padding = 48
): ExportBounds {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const el of elements) {
    minX = Math.min(minX, el.x);
    minY = Math.min(minY, el.y);
    maxX = Math.max(maxX, el.x + el.width);
    maxY = Math.max(maxY, el.y + el.height);
  }

  for (const stroke of strokes) {
    const pad = Math.max(4, stroke.width);
    for (const pt of stroke.points) {
      minX = Math.min(minX, pt.x - pad);
      minY = Math.min(minY, pt.y - pad);
      maxX = Math.max(maxX, pt.x + pad);
      maxY = Math.max(maxY, pt.y + pad);
    }
  }

  for (const conn of connections) {
    const { start, end } = resolveConnectionEndpoints(conn, allElementsForConnections);
    minX = Math.min(minX, start.x - 16, end.x - 16);
    minY = Math.min(minY, start.y - 16, end.y - 16);
    maxX = Math.max(maxX, start.x + 16, end.x + 16);
    maxY = Math.max(maxY, start.y + 16, end.y + 16);
  }

  if (!Number.isFinite(minX) || !Number.isFinite(maxX)) {
    return { x: 0, y: 0, width: 1200, height: 800 };
  }

  return {
    x: Math.floor(minX - padding),
    y: Math.floor(minY - padding),
    width: Math.max(120, Math.ceil(maxX - minX + padding * 2)),
    height: Math.max(120, Math.ceil(maxY - minY + padding * 2)),
  };
}

export function computeExportBounds(params: {
  doc: CreativeCanvasDoc;
  area: CreativeCanvasExportArea;
  viewportSize: { width: number; height: number };
  selectedElementIds: string[];
  selectedStrokeIds: string[];
  selectedConnectionIds: string[];
  customBounds?: ExportBounds;
}): ExportBounds {
  const {
    doc,
    area,
    viewportSize,
    selectedElementIds,
    selectedStrokeIds,
    selectedConnectionIds,
    customBounds,
  } = params;

  if (area === 'visible') {
    const zoom = Math.max(0.1, doc.viewport.zoom || 1);
    return {
      x: Math.round(-doc.viewport.x / zoom),
      y: Math.round(-doc.viewport.y / zoom),
      width: Math.max(200, Math.round((viewportSize.width || 1200) / zoom)),
      height: Math.max(200, Math.round((viewportSize.height || 800) / zoom)),
    };
  }

  if (area === 'selected') {
    const selEls = doc.elements.filter((el) => selectedElementIds.includes(el.id));
    const selStrokes = doc.strokes.filter((s) => selectedStrokeIds.includes(s.id));
    const selConns = doc.connections.filter((c) => selectedConnectionIds.includes(c.id));
    if (selEls.length + selStrokes.length + selConns.length > 0) {
      return computeBoundingBox(selEls, selStrokes, selConns, doc.elements, 32);
    }
  }

  if (area === 'selected_frame') {
    const frame =
      doc.elements.find(
        (el) => selectedElementIds.includes(el.id) && el.kind === 'frame'
      ) ?? doc.elements.find((el) => el.kind === 'frame');
    if (frame) {
      return {
        x: Math.round(frame.x),
        y: Math.round(frame.y),
        width: Math.max(100, Math.round(frame.width)),
        height: Math.max(100, Math.round(frame.height)),
      };
    }
  }

  if (area === 'custom' && customBounds) {
    return {
      x: Math.round(customBounds.x),
      y: Math.round(customBounds.y),
      width: Math.max(100, Math.round(customBounds.width)),
      height: Math.max(100, Math.round(customBounds.height)),
    };
  }

  return computeBoundingBox(doc.elements, doc.strokes, doc.connections, doc.elements, 48);
}

export function estimateExportOutput(params: {
  bounds: ExportBounds;
  format: CreativeCanvasExportFormat;
  scale: number;
  doc: CreativeCanvasDoc;
}): ExportEstimate {
  const { bounds, format, scale, doc } = params;
  const safeScale = Math.max(0.25, Math.min(8, scale || 1));
  const widthPx =
    format === 'json' || format === 'svg'
      ? Math.round(bounds.width)
      : Math.round(bounds.width * safeScale);
  const heightPx =
    format === 'json' || format === 'svg'
      ? Math.round(bounds.height)
      : Math.round(bounds.height * safeScale);
  const megapixels = (widthPx * heightPx) / 1_000_000;
  const exceedsLargeThreshold =
    format !== 'json' &&
    format !== 'svg' &&
    (widthPx > 4096 || heightPx > 4096 || megapixels > 25);

  let estimatedBytes = 1024;
  if (format === 'json') {
    const blobSum = doc.elements.reduce(
      (sum, el) => sum + (el.fileSize ?? el.blob?.size ?? 0) * 1.37,
      0
    );
    estimatedBytes = Math.round(
      2048 + doc.elements.length * 420 + doc.strokes.length * 260 + blobSum
    );
  } else if (format === 'svg') {
    const blobSum = doc.elements.reduce(
      (sum, el) => sum + (el.blob?.size ?? 0) * 1.37,
      0
    );
    estimatedBytes = Math.round(
      1800 + doc.elements.length * 400 + doc.strokes.length * 240 + blobSum
    );
  } else if (format === 'png') {
    estimatedBytes = Math.round(widthPx * heightPx * 0.35 + 12_000);
  } else if (format === 'jpeg' || format === 'pdf') {
    estimatedBytes = Math.round(widthPx * heightPx * 0.16 + 8_000);
  } else if (format === 'webp') {
    estimatedBytes = Math.round(widthPx * heightPx * 0.12 + 6_000);
  }

  return {
    bounds,
    widthPx,
    heightPx,
    megapixels,
    exceedsLargeThreshold,
    estimatedBytes,
  };
}

export async function serializeCreativeCanvasToJson(
  doc: CreativeCanvasDoc
): Promise<{ blob: Blob; filename: string }> {
  const blobs: Record<string, SerializedBlobPayload> = {};
  const elements = await Promise.all(
    doc.elements.map(async (el) => {
      let blobAssetKey: string | undefined;
      if (el.blob) {
        blobAssetKey = `cc_${doc.id}_${el.id}`;
        blobs[blobAssetKey] = {
          mimeType: el.mimeType || el.blob.type || 'application/octet-stream',
          fileName: el.fileName,
          base64: await blobToBase64(el.blob),
        };
      }
      const { blob: _b, ...rest } = el;
      return {
        ...rest,
        hasBinaryBlob: Boolean(el.blob),
        blobAssetKey,
      };
    })
  );

  const bundle: CreativeCanvasExportBundle = {
    format: 'messy-creative-canvas-v1',
    appName: 'Messy Inspiration',
    exportedAt: new Date().toISOString(),
    canvas: {
      ...doc,
      elements,
    },
    blobs,
  };

  const safeTitle = (doc.title || 'creative-canvas')
    .replace(/[\\/:*?"<>|]/g, '_')
    .slice(0, 48);
  return {
    blob: new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' }),
    filename: `${safeTitle}.creative-canvas.json`,
  };
}

export async function parseCreativeCanvasImport(
  file: File,
  language: AppLanguage = 'zh-TW'
): Promise<CreativeCanvasDoc> {
  const t = getTranslations(language);
  const raw = await file.text();
  let parsed: CreativeCanvasExportBundle;
  try {
    parsed = JSON.parse(raw) as CreativeCanvasExportBundle;
  } catch {
    throw new Error(t.services.invalidJsonFile);
  }

  if (
    !parsed ||
    parsed.format !== 'messy-creative-canvas-v1' ||
    !parsed.canvas ||
    !Array.isArray(parsed.canvas.elements)
  ) {
    throw new Error(t.creativeCanvas.importJsonError);
  }

  const blobsMap = parsed.blobs ?? {};
  const restoredElements: CreativeCanvasElement[] = parsed.canvas.elements.map((el) => {
    let blob: Blob | undefined;
    if (el.blobAssetKey && blobsMap[el.blobAssetKey]) {
      const payload = blobsMap[el.blobAssetKey];
      blob = base64ToBlob(payload.base64, payload.mimeType);
    }
    const { hasBinaryBlob: _h, blobAssetKey: _k, ...rest } = el;
    return { ...rest, blob };
  });

  const now = Date.now();
  return {
    ...parsed.canvas,
    id: `ccanvas_imp_${now}_${Math.random().toString(36).slice(2, 6)}`,
    title: parsed.canvas.title || file.name.replace(/\.json$/i, ''),
    elements: restoredElements,
    strokes: Array.isArray(parsed.canvas.strokes) ? parsed.canvas.strokes : [],
    connections: Array.isArray(parsed.canvas.connections)
      ? parsed.canvas.connections
      : [],
    isArchived: false,
    archivedAt: undefined,
    createdAt: parsed.canvas.createdAt || now,
    updatedAt: now,
    origin: 'imported',
  };
}

function svgAttrName(key: string): string {
  if (key === 'strokeLinecap') return 'stroke-linecap';
  if (key === 'strokeLinejoin') return 'stroke-linejoin';
  if (key === 'strokeDasharray') return 'stroke-dasharray';
  return key;
}

function serializeAttrs(attrs: Record<string, string | number>): string {
  return Object.entries(attrs)
    .map(([k, v]) => `${svgAttrName(k)}="${escapeXml(String(v))}"`)
    .join(' ');
}

function buildStrokeSvgPath(stroke: CreativeCanvasStroke): string {
  const pts = stroke.points;
  if (pts.length === 0) return '';
  if (pts.length === 1) {
    return `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)} L ${(pts[0].x + 0.1).toFixed(1)} ${pts[0].y.toFixed(1)}`;
  }
  let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const mx = ((pts[i].x + pts[i + 1].x) / 2).toFixed(1);
    const my = ((pts[i].y + pts[i + 1].y) / 2).toFixed(1);
    d += ` Q ${pts[i].x.toFixed(1)} ${pts[i].y.toFixed(1)} ${mx} ${my}`;
  }
  const last = pts[pts.length - 1];
  d += ` L ${last.x.toFixed(1)} ${last.y.toFixed(1)}`;
  return d;
}

export async function buildCreativeCanvasSvg(params: {
  doc: CreativeCanvasDoc;
  bounds: ExportBounds;
  transparentBackground: boolean;
  messyItems: CanvasItem[];
  language?: AppLanguage;
}): Promise<string> {
  const { doc, bounds, transparentBackground, messyItems, language = 'zh-TW' } = params;
  const bgInfo = resolveCanvasBackgroundInfo(doc);
  const isDarkBg = bgInfo.isDark && !transparentBackground;
  const baseFill = transparentBackground ? null : bgInfo.baseColor;
  const messyById = new Map(messyItems.map((it) => [it.id, it]));

  const dataUrlMap = new Map<string, string>();
  for (const el of doc.elements) {
    const linked = el.linkedCanvasItemId ? messyById.get(el.linkedCanvasItemId) : undefined;
    const candidateBlob = el.blob ?? linked?.blob;
    const candidateMime = el.mimeType ?? linked?.mimeType ?? candidateBlob?.type ?? '';
    if (candidateBlob && candidateMime.startsWith('image/')) {
      try {
        dataUrlMap.set(el.id, await blobToDataUrl(candidateBlob));
      } catch {
        // Ignore broken image conversion
      }
    }
  }

  const patternDefs: string[] = [];
  let patternOverlay = '';
  if (!transparentBackground) {
    if (doc.background === 'dotted') {
      patternDefs.push(
        `<pattern id="bg-pat" width="24" height="24" patternUnits="userSpaceOnUse"><circle cx="12" cy="12" r="1.2" fill="${bgInfo.dotRgba}"/></pattern>`
      );
      patternOverlay = `<rect x="${bounds.x}" y="${bounds.y}" width="${bounds.width}" height="${bounds.height}" fill="url(#bg-pat)"/>`;
    } else if (doc.background === 'grid') {
      patternDefs.push(
        `<pattern id="bg-pat" width="32" height="32" patternUnits="userSpaceOnUse"><path d="M 32 0 L 0 0 0 32" fill="none" stroke="${bgInfo.gridRgba}" stroke-width="1"/></pattern>`
      );
      patternOverlay = `<rect x="${bounds.x}" y="${bounds.y}" width="${bounds.width}" height="${bounds.height}" fill="url(#bg-pat)"/>`;
    } else if (doc.background === 'lined') {
      patternDefs.push(
        `<pattern id="bg-pat" width="32" height="32" patternUnits="userSpaceOnUse"><line x1="0" y1="31.5" x2="32" y2="31.5" stroke="${bgInfo.lineRgba}" stroke-width="1"/></pattern>`
      );
      patternOverlay = `<rect x="${bounds.x}" y="${bounds.y}" width="${bounds.width}" height="${bounds.height}" fill="url(#bg-pat)"/>`;
    }
  }

  const renderElementSvg = (el: CreativeCanvasElement): string => {
    const cx = el.x + el.width / 2;
    const cy = el.y + el.height / 2;
    const rotAttr = el.rotation ? ` transform="rotate(${el.rotation} ${cx} ${cy})"` : '';
    const opAttr =
      el.opacity !== undefined && el.opacity < 1 ? ` opacity="${el.opacity}"` : '';
    const linked = el.linkedCanvasItemId ? messyById.get(el.linkedCanvasItemId) : undefined;
    const textColor = el.textColor ?? (isDarkBg && el.kind === 'text_box' ? '#ECEAE4' : '#1E1F1C');
    const fontSize = el.fontSize ?? 14;
    const align = el.textAlign ?? 'left';
    const anchor = align === 'center' ? 'middle' : align === 'right' ? 'end' : 'start';

    const renderWrappedText = (
      rawText: string,
      padX: number,
      startY: number,
      maxWidth: number,
      color: string,
      size: number
    ) => {
      const approxChars = Math.max(8, (maxWidth - padX * 2) / (size * 0.72));
      const lines = wrapTextLines(rawText, approxChars);
      const lineHeight = Math.round(size * 1.45);
      const tx =
        align === 'center'
          ? el.x + el.width / 2
          : align === 'right'
            ? el.x + el.width - padX
            : el.x + padX;
      return lines
        .slice(0, Math.max(1, Math.floor((el.height - padX) / lineHeight)))
        .map(
          (line, idx) =>
            `<text x="${tx}" y="${startY + idx * lineHeight}" fill="${escapeXml(color)}" font-size="${size}" font-family="system-ui, -apple-system, sans-serif" text-anchor="${anchor}">${escapeXml(line)}</text>`
        )
        .join('');
    };

    if (el.kind === 'frame') {
      const stroke = el.borderColor ?? (isDarkBg ? '#5C615A' : '#9E9B92');
      const fill = el.backgroundColor ?? (isDarkBg ? 'rgba(255,255,255,0.03)' : 'rgba(255,255,255,0.42)');
      return `<g${rotAttr}${opAttr}>
        <rect x="${el.x}" y="${el.y}" width="${el.width}" height="${el.height}" rx="12" fill="${escapeXml(fill)}" stroke="${escapeXml(stroke)}" stroke-width="1.5" stroke-dasharray="6 4"/>
        <text x="${el.x + 12}" y="${el.y + 20}" fill="${escapeXml(isDarkBg ? '#D6D3CC' : '#5D5B55')}" font-size="12" font-weight="600" font-family="system-ui, sans-serif">${escapeXml(el.title || el.text || '')}</text>
      </g>`;
    }

    if (el.kind === 'shape') {
      const shapeType = el.shapeType ?? 'rounded_rect';
      const fill = el.backgroundColor ?? (isDarkBg ? '#272926' : '#FFFFFF');
      const stroke = el.borderColor ?? (isDarkBg ? '#78C4A8' : '#2F5E4E');
      const sw = el.strokeWidth ?? 2;
      const fillOpacity = el.fillOpacity ?? 1;
      const styleMode = el.shapeStyleMode ?? 'filled_outline';
      const paint = resolveShapePaint({
        shapeType,
        styleMode,
        fillHex: fill,
        fillOpacity,
        strokeHex: stroke,
        strokeWidth: sw,
      });
      const primitives = buildShapePrimitives(shapeType, el.width, el.height, sw);
      const shapeNodes = primitives
        .map((prim) => {
          const attrStr = serializeAttrs(prim.attrs);
          if (prim.role === 'arrowhead') {
            return `<${prim.tag} ${attrStr} fill="${escapeXml(paint.arrowheadFill)}" stroke="none"/>`;
          }
          if (prim.role === 'stroke_only') {
            return `<${prim.tag} ${attrStr} fill="none" stroke="${escapeXml(stroke)}" stroke-width="${Math.max(1.5, sw)}"/>`;
          }
          return `<${prim.tag} ${attrStr} fill="${escapeXml(paint.fill)}" fill-opacity="${paint.fillOpacity}" stroke="${escapeXml(paint.stroke)}" stroke-width="${paint.strokeWidth}" stroke-linejoin="round"/>`;
        })
        .join('');

      const shapeTextColor =
        el.textColor ??
        (isOpenStrokeShape(shapeType) || styleMode === 'outline' || fillOpacity < 0.45
          ? isDarkBg
            ? '#ECEAE4'
            : '#1E1F1C'
          : isDarkColor(fill)
            ? '#F4F3EE'
            : '#1E1F1C');

      const txt = el.text
        ? renderWrappedText(el.text, 14, el.y + el.height / 2 - fontSize / 2 + 8, el.width, shapeTextColor, fontSize)
        : '';
      return `<g${rotAttr}${opAttr}><g transform="translate(${el.x} ${el.y})">${shapeNodes}</g>${txt}</g>`;
    }

    if (el.kind === 'sticky_note') {
      const bg = el.backgroundColor ?? '#FAF0CA';
      const border = el.borderColor ?? (isDarkColor(bg) ? 'rgba(255,255,255,0.18)' : 'rgba(30,31,28,0.16)');
      const stickyTxtColor = el.textColor ?? (isDarkColor(bg) ? '#F4F3EE' : '#1E1F1C');
      return `<g${rotAttr}${opAttr}>
        <rect x="${el.x}" y="${el.y}" width="${el.width}" height="${el.height}" rx="8" fill="${escapeXml(bg)}" stroke="${escapeXml(border)}" stroke-width="1.2"/>
        ${renderWrappedText(el.text ?? '', 14, el.y + 28, el.width, stickyTxtColor, fontSize)}
      </g>`;
    }

    if (el.kind === 'text_box') {
      return `<g${rotAttr}${opAttr}>${renderWrappedText(el.text ?? '', 8, el.y + fontSize + 6, el.width, textColor, fontSize)}</g>`;
    }

    if (el.kind === 'image') {
      const href = dataUrlMap.get(el.id);
      const safeClipId = `clip_${el.id.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
      const ix = el.x;
      const iy = el.y;
      const iw = Math.max(20, el.width);
      const ih = Math.max(20, el.height);

      if (el.imageMask === 'circle') {
        patternDefs.push(
          `<clipPath id="${safeClipId}"><ellipse cx="${cx}" cy="${cy}" rx="${iw / 2}" ry="${ih / 2}"/></clipPath>`
        );
      } else {
        const rx = el.imageMask === 'rounded_rect' ? 16 : 8;
        patternDefs.push(
          `<clipPath id="${safeClipId}"><rect x="${ix}" y="${iy}" width="${iw}" height="${ih}" rx="${rx}"/></clipPath>`
        );
      }

      const flipTransform =
        el.flipX || el.flipY
          ? ` transform="translate(${cx} ${cy}) scale(${el.flipX ? -1 : 1} ${el.flipY ? -1 : 1}) translate(${-cx} ${-cy})"`
          : '';

      const crop = el.crop;
      const hasCrop = Boolean(
        crop &&
          crop.width > 0.01 &&
          crop.height > 0.01 &&
          (crop.x > 0.005 || crop.y > 0.005 || crop.width < 0.995 || crop.height < 0.995)
      );

      let imgTag = '';
      if (href) {
        if (hasCrop && crop) {
          const cw = Math.max(0.01, crop.width);
          const ch = Math.max(0.01, crop.height);
          imgTag = `<image href="${href}" x="${ix - (crop.x / cw) * iw}" y="${iy - (crop.y / ch) * ih}" width="${iw / cw}" height="${ih / ch}" preserveAspectRatio="none"/>`;
        } else {
          imgTag = `<image href="${href}" x="${ix + 2}" y="${iy + 2}" width="${Math.max(16, iw - 4)}" height="${Math.max(16, ih - 4)}" preserveAspectRatio="xMidYMid meet"/>`;
        }
      }

      const frameShape =
        el.imageMask === 'circle'
          ? `<ellipse cx="${cx}" cy="${cy}" rx="${iw / 2}" ry="${ih / 2}" fill="${isDarkBg ? '#232421' : '#FFFFFF'}" stroke="${isDarkBg ? 'rgba(255,255,255,0.14)' : 'rgba(30,31,28,0.14)'}"/>`
          : `<rect x="${ix}" y="${iy}" width="${iw}" height="${ih}" rx="${el.imageMask === 'rounded_rect' ? 16 : 8}" fill="${isDarkBg ? '#232421' : '#FFFFFF'}" stroke="${isDarkBg ? 'rgba(255,255,255,0.14)' : 'rgba(30,31,28,0.14)'}"/>`;

      return `<g${rotAttr}${opAttr}>
        ${frameShape}
        ${
          href
            ? `<g clip-path="url(#${safeClipId})"><g${flipTransform}>${imgTag}</g></g>`
            : `<text x="${el.x + 12}" y="${el.y + 28}" fill="${isDarkBg ? '#ECEAE4' : '#5D5B55'}" font-size="12" font-family="system-ui, sans-serif">${escapeXml(el.fileName || el.title || 'Image')}</text>`
        }
      </g>`;
    }

    // File or linked Messy Space material
    const displayTitle = linked?.title || el.title || el.fileName || 'Material';
    const displayBody =
      linked?.content ||
      linked?.textPreview ||
      linked?.url ||
      el.text ||
      el.textPreview ||
      (el.linkedCanvasItemId && !linked
        ? getTranslations(language).creativeCanvas.sourceRemovedNotice
        : '');
    const href = dataUrlMap.get(el.id);

    return `<g${rotAttr}${opAttr}>
      <rect x="${el.x}" y="${el.y}" width="${el.width}" height="${el.height}" rx="10" fill="${escapeXml(el.backgroundColor ?? (isDarkBg ? '#232421' : '#FFFFFF'))}" stroke="${escapeXml(el.borderColor ?? '#2F5E4E')}" stroke-width="1.4"/>
      <text x="${el.x + 14}" y="${el.y + 24}" fill="${isDarkBg ? '#ECEAE4' : '#1E1F1C'}" font-size="13" font-weight="600" font-family="system-ui, sans-serif">${escapeXml(displayTitle.slice(0, 32))}</text>
      ${
        href
          ? `<image href="${href}" x="${el.x + 12}" y="${el.y + 34}" width="${Math.max(24, el.width - 24)}" height="${Math.max(24, el.height - 46)}" preserveAspectRatio="xMidYMid meet"/>`
          : renderWrappedText(displayBody, 14, el.y + 46, el.width, isDarkBg ? '#C2BEB5' : '#4F4D47', 12)
      }
    </g>`;
  };

  const renderConnectionSvg = (conn: CreativeCanvasConnection): string => {
    const { start, end } = resolveConnectionEndpoints(conn, doc.elements);
    const dx = end.x - start.x;
    const pathD =
      conn.kind === 'connector'
        ? `M ${start.x.toFixed(1)} ${start.y.toFixed(1)} C ${(start.x + dx * 0.45).toFixed(1)} ${start.y.toFixed(1)}, ${(end.x - dx * 0.45).toFixed(1)} ${end.y.toFixed(1)}, ${end.x.toFixed(1)} ${end.y.toFixed(1)}`
        : `M ${start.x.toFixed(1)} ${start.y.toFixed(1)} L ${end.x.toFixed(1)} ${end.y.toFixed(1)}`;
    const markerAttr =
      conn.kind === 'arrow' || conn.kind === 'connector'
        ? ' marker-end="url(#cc-arrow)"'
        : '';
    const midX = (start.x + end.x) / 2;
    const midY = (start.y + end.y) / 2;
    return `<g>
      <path d="${pathD}" fill="none" stroke="${escapeXml(conn.color)}" stroke-width="${conn.strokeWidth}" stroke-linecap="round"${markerAttr}/>
      ${
        conn.label
          ? `<rect x="${midX - 42}" y="${midY - 12}" width="84" height="22" rx="4" fill="${isDarkBg ? '#232421' : '#FFFFFF'}" stroke="${escapeXml(conn.color)}" stroke-width="1"/>
             <text x="${midX}" y="${midY + 3}" text-anchor="middle" font-size="11" fill="${isDarkBg ? '#ECEAE4' : '#1E1F1C'}" font-family="system-ui, sans-serif">${escapeXml(conn.label)}</text>`
          : ''
      }
    </g>`;
  };

  const renderStrokeSvg = (stroke: CreativeCanvasStroke): string => {
    const d = buildStrokeSvgPath(stroke);
    if (!d) return '';
    const sw = stroke.tool === 'highlighter' ? stroke.width * 2.4 : stroke.width;
    return `<path d="${d}" fill="none" stroke="${escapeXml(stroke.color)}" stroke-width="${sw}" stroke-opacity="${stroke.opacity}" stroke-linecap="round" stroke-linejoin="round"/>`;
  };

  type RenderLayer =
    | { z: number; seq: number; markup: string };

  const layers: RenderLayer[] = [];
  let seq = 0;
  for (const el of doc.elements) {
    layers.push({ z: el.zIndex, seq: seq++, markup: renderElementSvg(el) });
  }
  for (const conn of doc.connections) {
    layers.push({ z: conn.zIndex, seq: seq++, markup: renderConnectionSvg(conn) });
  }
  for (const st of doc.strokes) {
    const markup = renderStrokeSvg(st);
    if (markup) layers.push({ z: st.zIndex, seq: seq++, markup });
  }

  layers.sort((a, b) => (a.z !== b.z ? a.z - b.z : a.seq - b.seq));

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${bounds.width}" height="${bounds.height}" viewBox="${bounds.x} ${bounds.y} ${bounds.width} ${bounds.height}">
    <defs>
      <marker id="cc-arrow" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
        <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#2F5E4E"/>
      </marker>
      ${patternDefs.join('\n')}
    </defs>
    ${baseFill ? `<rect x="${bounds.x}" y="${bounds.y}" width="${bounds.width}" height="${bounds.height}" fill="${baseFill}"/>` : ''}
    ${patternOverlay}
    ${layers.map((l) => l.markup).join('\n')}
  </svg>`;
}

function buildMinimalPdfFromJpeg(
  jpegBytes: Uint8Array,
  pixelWidth: number,
  pixelHeight: number
): Blob {
  // Fit page neatly at 72 DPI equivalent points preserving aspect ratio
  const ptWidth = Math.max(100, Math.round((pixelWidth * 72) / 96));
  const ptHeight = Math.max(100, Math.round((pixelHeight * 72) / 96));

  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];
  let cursor = 0;

  const pushStr = (s: string) => {
    const bytes = encoder.encode(s);
    chunks.push(bytes);
    cursor += bytes.length;
  };
  const pushBytes = (b: Uint8Array) => {
    chunks.push(b);
    cursor += b.length;
  };

  pushStr('%PDF-1.4\n');

  // Obj 1: Catalog
  offsets.push(cursor);
  pushStr('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  // Obj 2: Pages
  offsets.push(cursor);
  pushStr('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n');

  // Obj 3: Page
  offsets.push(cursor);
  pushStr(
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /Resources << /XObject << /Im0 4 0 R >> >> /MediaBox [0 0 ${ptWidth} ${ptHeight}] /Contents 5 0 R >>\nendobj\n`
  );

  // Obj 4: JPEG XObject Image
  offsets.push(cursor);
  pushStr(
    `4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${pixelWidth} /Height ${pixelHeight} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.length} >>\nstream\n`
  );
  pushBytes(jpegBytes);
  pushStr('\nendstream\nendobj\n');

  // Obj 5: Content stream
  const contentStream = `q\n${ptWidth} 0 0 ${ptHeight} 0 0 cm\n/Im0 Do\nQ\n`;
  offsets.push(cursor);
  pushStr(
    `5 0 obj\n<< /Length ${contentStream.length} >>\nstream\n${contentStream}endstream\nendobj\n`
  );

  const xrefOffset = cursor;
  pushStr(`xref\n0 ${offsets.length + 1}\n0000000000 65535 f \n`);
  for (const off of offsets) {
    pushStr(`${String(off).padStart(10, '0')} 00000 n \n`);
  }
  pushStr(
    `trailer\n<< /Size ${offsets.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`
  );

  return new Blob(chunks as BlobPart[], { type: 'application/pdf' });
}

async function renderSvgToRasterBlob(
  svgMarkup: string,
  widthPx: number,
  heightPx: number,
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp',
  fillFallbackHex?: string
): Promise<Blob> {
  const svgBlob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
  const svgUrl = URL.createObjectURL(svgBlob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Failed to rasterize SVG canvas export'));
      image.src = svgUrl;
    });

    const canvas = document.createElement('canvas');
    canvas.width = widthPx;
    canvas.height = heightPx;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('2D canvas context unavailable');
    }

    if (fillFallbackHex) {
      ctx.fillStyle = fillFallbackHex;
      ctx.fillRect(0, 0, widthPx, heightPx);
    }
    ctx.drawImage(img, 0, 0, widthPx, heightPx);

    const outBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, mimeType, mimeType === 'image/png' ? undefined : 0.92)
    );
    if (!outBlob) {
      throw new Error(`Browser failed to encode ${mimeType}`);
    }
    return outBlob;
  } finally {
    URL.revokeObjectURL(svgUrl);
  }
}

export async function exportCreativeCanvasFile(params: {
  doc: CreativeCanvasDoc;
  format: CreativeCanvasExportFormat;
  bounds: ExportBounds;
  scale: number;
  transparentBackground: boolean;
  messyItems: CanvasItem[];
  language?: AppLanguage;
}): Promise<{ blob: Blob; filename: string }> {
  const {
    doc,
    format,
    bounds,
    scale,
    transparentBackground,
    messyItems,
    language = 'zh-TW',
  } = params;

  const safeTitle = (doc.title || 'creative-canvas')
    .replace(/[\\/:*?"<>|]/g, '_')
    .slice(0, 48);

  if (format === 'json') {
    return serializeCreativeCanvasToJson(doc);
  }

  const effectiveTransparent =
    transparentBackground && (format === 'png' || format === 'webp' || format === 'svg');
  const svg = await buildCreativeCanvasSvg({
    doc,
    bounds,
    transparentBackground: effectiveTransparent,
    messyItems,
    language,
  });

  if (format === 'svg') {
    return {
      blob: new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }),
      filename: `${safeTitle}.svg`,
    };
  }

  const safeScale = Math.max(0.25, Math.min(8, scale || 1));
  const widthPx = Math.round(bounds.width * safeScale);
  const heightPx = Math.round(bounds.height * safeScale);
  const opaqueFallback = resolveCanvasBackgroundInfo(doc).baseColor ?? '#FFFFFF';

  if (format === 'png') {
    const blob = await renderSvgToRasterBlob(
      svg,
      widthPx,
      heightPx,
      'image/png',
      effectiveTransparent ? undefined : opaqueFallback
    );
    return { blob, filename: `${safeTitle}.png` };
  }

  if (format === 'webp') {
    const blob = await renderSvgToRasterBlob(
      svg,
      widthPx,
      heightPx,
      'image/webp',
      effectiveTransparent ? undefined : opaqueFallback
    );
    return { blob, filename: `${safeTitle}.webp` };
  }

  if (format === 'jpeg') {
    const blob = await renderSvgToRasterBlob(
      svg,
      widthPx,
      heightPx,
      'image/jpeg',
      opaqueFallback
    );
    return { blob, filename: `${safeTitle}.jpeg` };
  }

  // PDF format: render crisp high-res JPEG stream wrapped inside pure PDF 1.4
  const jpegBlob = await renderSvgToRasterBlob(
    svg,
    widthPx,
    heightPx,
    'image/jpeg',
    opaqueFallback
  );
  const jpegBytes = new Uint8Array(await jpegBlob.arrayBuffer());
  const pdfBlob = buildMinimalPdfFromJpeg(jpegBytes, widthPx, heightPx);
  return { blob: pdfBlob, filename: `${safeTitle}.pdf` };
}
