import {
  CanvasItem,
  CreativeCanvasDoc,
  CreativePreviewData,
  VersionTargetKind,
} from '../types/models';

export interface DiffLine {
  type: 'unchanged' | 'added' | 'removed';
  oldLineNum: number | null;
  newLineNum: number | null;
  text: string;
}

export interface LineDiffResult {
  lines: DiffLine[];
  addedCount: number;
  removedCount: number;
  unchangedCount: number;
}

/**
 * Computes a clean, deterministic line-by-line diff between two plain-text strings
 * using an LCS dynamic programming pass with prefix/suffix trimming and a safe
 * cell-count cap so large creative drafts stay responsive offline.
 */
export function computeLineDiff(
  oldText: string,
  newText: string
): LineDiffResult {
  const oldLines = oldText.length === 0 ? [] : oldText.split(/\r?\n/);
  const newLines = newText.length === 0 ? [] : newText.split(/\r?\n/);

  let prefix = 0;
  while (
    prefix < oldLines.length &&
    prefix < newLines.length &&
    oldLines[prefix] === newLines[prefix]
  ) {
    prefix++;
  }

  let suffix = 0;
  while (
    suffix < oldLines.length - prefix &&
    suffix < newLines.length - prefix &&
    oldLines[oldLines.length - 1 - suffix] ===
      newLines[newLines.length - 1 - suffix]
  ) {
    suffix++;
  }

  const lines: DiffLine[] = [];
  let addedCount = 0;
  let removedCount = 0;
  let unchangedCount = 0;

  for (let i = 0; i < prefix; i++) {
    lines.push({
      type: 'unchanged',
      oldLineNum: i + 1,
      newLineNum: i + 1,
      text: oldLines[i],
    });
    unchangedCount++;
  }

  const midOld = oldLines.slice(prefix, oldLines.length - suffix);
  const midNew = newLines.slice(prefix, newLines.length - suffix);

  if (midOld.length * midNew.length <= 200000) {
    const m = midOld.length;
    const n = midNew.length;
    const dp: number[][] = Array.from({ length: m + 1 }, () =>
      new Array<number>(n + 1).fill(0)
    );

    for (let i = m - 1; i >= 0; i--) {
      for (let j = n - 1; j >= 0; j--) {
        if (midOld[i] === midNew[j]) {
          dp[i][j] = dp[i + 1][j + 1] + 1;
        } else {
          dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
        }
      }
    }

    let i = 0;
    let j = 0;
    while (i < m && j < n) {
      if (midOld[i] === midNew[j]) {
        lines.push({
          type: 'unchanged',
          oldLineNum: prefix + i + 1,
          newLineNum: prefix + j + 1,
          text: midOld[i],
        });
        unchangedCount++;
        i++;
        j++;
      } else if (dp[i + 1][j] >= dp[i][j + 1]) {
        lines.push({
          type: 'removed',
          oldLineNum: prefix + i + 1,
          newLineNum: null,
          text: midOld[i],
        });
        removedCount++;
        i++;
      } else {
        lines.push({
          type: 'added',
          oldLineNum: null,
          newLineNum: prefix + j + 1,
          text: midNew[j],
        });
        addedCount++;
        j++;
      }
    }
    while (i < m) {
      lines.push({
        type: 'removed',
        oldLineNum: prefix + i + 1,
        newLineNum: null,
        text: midOld[i],
      });
      removedCount++;
      i++;
    }
    while (j < n) {
      lines.push({
        type: 'added',
        oldLineNum: null,
        newLineNum: prefix + j + 1,
        text: midNew[j],
      });
      addedCount++;
      j++;
    }
  } else {
    // Fallback for extremely large multi-thousand-line texts
    for (let i = 0; i < midOld.length; i++) {
      lines.push({
        type: 'removed',
        oldLineNum: prefix + i + 1,
        newLineNum: null,
        text: midOld[i],
      });
      removedCount++;
    }
    for (let j = 0; j < midNew.length; j++) {
      lines.push({
        type: 'added',
        oldLineNum: null,
        newLineNum: prefix + j + 1,
        text: midNew[j],
      });
      addedCount++;
    }
  }

  for (let k = 0; k < suffix; k++) {
    const oldIdx = oldLines.length - suffix + k;
    const newIdx = newLines.length - suffix + k;
    lines.push({
      type: 'unchanged',
      oldLineNum: oldIdx + 1,
      newLineNum: newIdx + 1,
      text: oldLines[oldIdx],
    });
    unchangedCount++;
  }

  return { lines, addedCount, removedCount, unchangedCount };
}

export function serializeCreativePreviewSnapshot(
  preview: CreativePreviewData
): {
  plainText: string;
  structuredPayload: string;
  targetTitle: string;
} {
  const parts: string[] = [];
  parts.push(`# ${preview.conceptTitle || 'Creative Preview'}`);
  if (preview.canonKind || preview.templateKind) {
    const meta = [
      preview.canonKind ? `Canon/Timeline: ${preview.canonKind}` : '',
      preview.templateKind ? `Template: ${preview.templateKind}` : '',
    ]
      .filter(Boolean)
      .join(' · ');
    if (meta) parts.push(meta);
  }
  if (preview.conceptSummary.trim()) {
    parts.push('', preview.conceptSummary.trim());
  }

  if (preview.fragments.length > 0) {
    parts.push('', '## Characters & Worldbuilding');
    preview.fragments.forEach((f) => {
      parts.push(`- [${f.kind}] ${f.name}: ${f.summary}`);
    });
  }

  if (preview.establishedItems.length > 0) {
    parts.push('', '## Established Ideas');
    preview.establishedItems.forEach((it) => {
      if (it.text.trim()) parts.push(`- ${it.text.trim()}`);
    });
  }

  if (preview.undecidedItems.length > 0) {
    parts.push('', '## Undecided / Open Directions');
    preview.undecidedItems.forEach((it) => {
      if (it.text.trim()) parts.push(`- ${it.text.trim()}`);
    });
  }

  if (preview.openQuestions.length > 0) {
    parts.push('', '## Open Questions');
    preview.openQuestions.forEach((it) => {
      if (it.text.trim()) parts.push(`- ${it.text.trim()}`);
    });
  }

  if (preview.customSections && preview.customSections.length > 0) {
    preview.customSections.forEach((sec) => {
      parts.push('', `## ${sec.title || 'Custom Section'}`);
      if (sec.content.trim()) {
        parts.push(sec.content.trim());
      }
    });
  }

  if (preview.linkedCanvasItemIds.length > 0) {
    parts.push('', `Linked Messy Space IDs: ${preview.linkedCanvasItemIds.join(', ')}`);
  }

  return {
    plainText: parts.join('\n'),
    structuredPayload: JSON.stringify(preview),
    targetTitle: preview.conceptTitle || 'Creative Preview',
  };
}

export function serializeCanvasItemSnapshot(item: CanvasItem): {
  plainText: string;
  structuredPayload: string;
  targetTitle: string;
} {
  const { blob: _blob, ...serializable } = item;
  const lines: string[] = [
    `Title: ${item.title || item.fileName || item.id}`,
    `Type: ${item.type} · Tone: ${item.tone}`,
  ];
  if (item.url) lines.push(`URL: ${item.url}`);
  if (item.content.trim()) {
    lines.push('', item.content.trim());
  }
  if (item.textPreview?.trim() && item.textPreview.trim() !== item.content.trim()) {
    lines.push('', '--- File Text Preview ---', item.textPreview.trim());
  }

  return {
    plainText: lines.join('\n'),
    structuredPayload: JSON.stringify(serializable),
    targetTitle: item.title || item.fileName || item.id,
  };
}

export function serializeCreativeCanvasSnapshot(doc: CreativeCanvasDoc): {
  plainText: string;
  structuredPayload: string;
  targetTitle: string;
} {
  const { elements, ...docRest } = doc;
  const serializableDoc = {
    ...docRest,
    elements: elements.map(({ blob: _b, ...elRest }) => elRest),
  };

  const lines: string[] = [
    `Canvas: ${doc.title}`,
    `Background: ${doc.background}`,
    `Elements: ${doc.elements.length} · Strokes: ${doc.strokes.length} · Connections: ${doc.connections.length}`,
  ];

  const sortedElements = [...doc.elements].sort((a, b) => a.zIndex - b.zIndex);
  if (sortedElements.length > 0) {
    lines.push('', '## Canvas Text & Objects');
    sortedElements.forEach((el) => {
      const label = [el.title, el.text, el.fileName, el.url]
        .filter((s) => Boolean(s && s.trim()))
        .join(' — ');
      lines.push(
        `- (${el.kind}) ${label || el.id} [${Math.round(el.x)}, ${Math.round(el.y)}]`
      );
    });
  }

  if (doc.connections.some((c) => c.label?.trim())) {
    lines.push('', '## Connector Labels');
    doc.connections.forEach((c) => {
      if (c.label?.trim()) {
        lines.push(`- ${c.label.trim()}`);
      }
    });
  }

  return {
    plainText: lines.join('\n'),
    structuredPayload: JSON.stringify(serializableDoc),
    targetTitle: doc.title,
  };
}

export function resolveLiveTargetSnapshotData(
  kind: VersionTargetKind,
  targetId: string,
  creativePreview: CreativePreviewData | CreativePreviewData[] | null,
  canvasItems: CanvasItem[],
  creativeCanvases: CreativeCanvasDoc[]
): { exists: boolean; targetTitle: string; plainText: string } | null {
  if (kind === 'creative_preview') {
    const matched = Array.isArray(creativePreview)
      ? creativePreview.find((p) => p.id === targetId) ??
        (targetId === 'preview-main' ? creativePreview[0] : undefined)
      : creativePreview;
    if (!matched) return { exists: false, targetTitle: targetId, plainText: '' };
    const ser = serializeCreativePreviewSnapshot(matched);
    return { exists: true, targetTitle: ser.targetTitle, plainText: ser.plainText };
  }
  if (kind === 'messy_space_note') {
    const item = canvasItems.find((c) => c.id === targetId);
    if (!item) return { exists: false, targetTitle: targetId, plainText: '' };
    const ser = serializeCanvasItemSnapshot(item);
    return { exists: true, targetTitle: ser.targetTitle, plainText: ser.plainText };
  }
  if (kind === 'creative_canvas') {
    const cc = creativeCanvases.find((c) => c.id === targetId);
    if (!cc) return { exists: false, targetTitle: targetId, plainText: '' };
    const ser = serializeCreativeCanvasSnapshot(cc);
    return { exists: true, targetTitle: ser.targetTitle, plainText: ser.plainText };
  }
  return null;
}
