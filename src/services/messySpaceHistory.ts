import type { CanvasItem } from '../types/models';

export const DEFAULT_HISTORY_LIMIT = 60;
export const DEFAULT_COALESCE_WINDOW_MS = 800;

export interface HistoryEntry {
  items: CanvasItem[];
  label?: string;
  timestamp: number;
  coalesceKey?: string;
}

export interface MessySpaceHistoryState {
  past: HistoryEntry[];
  future: HistoryEntry[];
  maxSteps: number;
  lastPushTimestamp: number;
  lastCoalesceKey?: string;
}

export interface CanvasItemsDiff {
  toSave: CanvasItem[];
  toDeleteIds: string[];
}

/**
 * Shallow-clones a CanvasItem while preserving binary Blob references by identity
 * (never JSON-cloning or duplicating Blob bytes in memory).
 */
export function cloneCanvasItemShallow(item: CanvasItem): CanvasItem {
  return {
    ...item,
    ...(item.tags ? { tags: [...item.tags] } : {}),
    ...(item.buddyAccess
      ? {
          buddyAccess: {
            ...item.buddyAccess,
            buddyPermissions: { ...item.buddyAccess.buddyPermissions },
          },
        }
      : {}),
  };
}

export function cloneCanvasItems(items: CanvasItem[]): CanvasItem[] {
  return items.map(cloneCanvasItemShallow);
}

/**
 * Checks whether two CanvasItem objects represent identical user-visible state
 * (ignoring nothing except exact Blob reference identity and deep array equality on tags).
 */
export function areCanvasItemsEqual(a: CanvasItem, b: CanvasItem): boolean {
  if (a === b) return true;
  if (
    a.id !== b.id ||
    a.spaceId !== b.spaceId ||
    a.type !== b.type ||
    a.title !== b.title ||
    a.content !== b.content ||
    a.url !== b.url ||
    a.fileName !== b.fileName ||
    a.mimeType !== b.mimeType ||
    a.fileSize !== b.fileSize ||
    a.blob !== b.blob ||
    a.textPreview !== b.textPreview ||
    a.tone !== b.tone ||
    a.x !== b.x ||
    a.y !== b.y ||
    a.width !== b.width ||
    a.height !== b.height ||
    a.zIndex !== b.zIndex ||
    a.createdAt !== b.createdAt ||
    a.updatedAt !== b.updatedAt ||
    Boolean(a.isPinned) !== Boolean(b.isPinned) ||
    a.origin !== b.origin ||
    a.contentStatus !== b.contentStatus ||
    a.contentStatusUpdatedAt !== b.contentStatusUpdatedAt
  ) {
    return false;
  }

  const tagsA = a.tags ?? [];
  const tagsB = b.tags ?? [];
  if (tagsA.length !== tagsB.length) return false;
  for (let i = 0; i < tagsA.length; i++) {
    if (tagsA[i] !== tagsB[i]) return false;
  }

  const accessA = a.buddyAccess;
  const accessB = b.buddyAccess;
  if (accessA !== accessB) {
    if (!accessA || !accessB) return false;
    if (Boolean(accessA.allowAllBuddies) !== Boolean(accessB.allowAllBuddies)) {
      return false;
    }
    const permsA = accessA.buddyPermissions ?? {};
    const permsB = accessB.buddyPermissions ?? {};
    const keysA = Object.keys(permsA);
    const keysB = Object.keys(permsB);
    if (keysA.length !== keysB.length) return false;
    for (const k of keysA) {
      if (permsA[k] !== permsB[k]) return false;
    }
  }

  return true;
}

export function areCanvasItemListsEqual(a: CanvasItem[], b: CanvasItem[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (!areCanvasItemsEqual(a[i], b[i])) return false;
  }
  return true;
}

export function createMessySpaceHistory(
  maxSteps: number = DEFAULT_HISTORY_LIMIT
): MessySpaceHistoryState {
  return {
    past: [],
    future: [],
    maxSteps: Math.max(1, maxSteps),
    lastPushTimestamp: 0,
    lastCoalesceKey: undefined,
  };
}

/**
 * Computes which items need to be saved or deleted in IndexedDB when transitioning
 * from `prev` to `next`. Keeps Blob references intact.
 */
export function diffCanvasItems(prev: CanvasItem[], next: CanvasItem[]): CanvasItemsDiff {
  const prevMap = new Map<string, CanvasItem>();
  for (const item of prev) {
    prevMap.set(item.id, item);
  }

  const nextIds = new Set<string>();
  const toSave: CanvasItem[] = [];

  for (const item of next) {
    nextIds.add(item.id);
    const before = prevMap.get(item.id);
    if (!before || !areCanvasItemsEqual(before, item)) {
      toSave.push(item);
    }
  }

  const toDeleteIds: string[] = [];
  for (const item of prev) {
    if (!nextIds.has(item.id)) {
      toDeleteIds.push(item.id);
    }
  }

  return { toSave, toDeleteIds };
}

export interface PushHistoryOptions {
  label?: string;
  coalesceKey?: string;
  coalesceWindowMs?: number;
  now?: number;
}

/**
 * Records the `beforeItems` snapshot into the past stack and clears redo history.
 * When `coalesceKey` matches the previous push within `coalesceWindowMs`, it keeps
 * the earlier snapshot so rapid typing/editing coalesces into a single Undo step.
 */
export function pushHistorySnapshot(
  state: MessySpaceHistoryState,
  beforeItems: CanvasItem[],
  options: PushHistoryOptions = {}
): MessySpaceHistoryState {
  const now = options.now ?? Date.now();
  const windowMs = options.coalesceWindowMs ?? DEFAULT_COALESCE_WINDOW_MS;
  const coalesceKey = options.coalesceKey;

  if (
    coalesceKey &&
    state.lastCoalesceKey === coalesceKey &&
    state.past.length > 0 &&
    now - state.lastPushTimestamp <= windowMs
  ) {
    // Keep the original baseline snapshot for this typing burst, just extend timestamp
    // and clear redo stack in case anything lingered.
    return {
      ...state,
      future: [],
      lastPushTimestamp: now,
      lastCoalesceKey: coalesceKey,
    };
  }

  const entry: HistoryEntry = {
    items: cloneCanvasItems(beforeItems),
    label: options.label,
    timestamp: now,
    coalesceKey,
  };

  const nextPast =
    state.past.length >= state.maxSteps
      ? [...state.past.slice(state.past.length - state.maxSteps + 1), entry]
      : [...state.past, entry];

  return {
    ...state,
    past: nextPast,
    future: [],
    lastPushTimestamp: now,
    lastCoalesceKey: coalesceKey,
  };
}

/**
 * Breaks the current typing coalesce window (e.g. on blur, undo/redo, or discrete action).
 */
export function breakHistoryCoalesce(state: MessySpaceHistoryState): MessySpaceHistoryState {
  if (!state.lastCoalesceKey) return state;
  return {
    ...state,
    lastCoalesceKey: undefined,
  };
}

/**
 * Discards the most recent past snapshot if a gesture (e.g. drag/resize) ended without changing anything.
 */
export function dropLastSnapshotIfUnchanged(
  state: MessySpaceHistoryState,
  currentItems: CanvasItem[]
): MessySpaceHistoryState {
  if (state.past.length === 0) return state;
  const top = state.past[state.past.length - 1];
  if (!areCanvasItemListsEqual(top.items, currentItems)) return state;
  return {
    ...state,
    past: state.past.slice(0, -1),
    lastCoalesceKey: undefined,
  };
}

export interface HistoryStepResult {
  state: MessySpaceHistoryState;
  items: CanvasItem[];
  diff: CanvasItemsDiff;
  label?: string;
}

export function undoMessySpace(
  state: MessySpaceHistoryState,
  currentItems: CanvasItem[]
): HistoryStepResult | null {
  if (state.past.length === 0) return null;

  const targetEntry = state.past[state.past.length - 1];
  const nextPast = state.past.slice(0, -1);
  const redoEntry: HistoryEntry = {
    items: cloneCanvasItems(currentItems),
    label: targetEntry.label,
    timestamp: Date.now(),
  };

  const nextFuture =
    state.future.length >= state.maxSteps
      ? [...state.future.slice(state.future.length - state.maxSteps + 1), redoEntry]
      : [...state.future, redoEntry];

  const restored = cloneCanvasItems(targetEntry.items);
  return {
    state: {
      ...state,
      past: nextPast,
      future: nextFuture,
      lastCoalesceKey: undefined,
      lastPushTimestamp: 0,
    },
    items: restored,
    diff: diffCanvasItems(currentItems, restored),
    label: targetEntry.label,
  };
}

export function redoMessySpace(
  state: MessySpaceHistoryState,
  currentItems: CanvasItem[]
): HistoryStepResult | null {
  if (state.future.length === 0) return null;

  const targetEntry = state.future[state.future.length - 1];
  const nextFuture = state.future.slice(0, -1);
  const undoEntry: HistoryEntry = {
    items: cloneCanvasItems(currentItems),
    label: targetEntry.label,
    timestamp: Date.now(),
  };

  const nextPast =
    state.past.length >= state.maxSteps
      ? [...state.past.slice(state.past.length - state.maxSteps + 1), undoEntry]
      : [...state.past, undoEntry];

  const restored = cloneCanvasItems(targetEntry.items);
  return {
    state: {
      ...state,
      past: nextPast,
      future: nextFuture,
      lastCoalesceKey: undefined,
      lastPushTimestamp: 0,
    },
    items: restored,
    diff: diffCanvasItems(currentItems, restored),
    label: targetEntry.label,
  };
}

export function getHistoryCounts(state: MessySpaceHistoryState): {
  undoCount: number;
  redoCount: number;
  canUndo: boolean;
  canRedo: boolean;
} {
  return {
    undoCount: state.past.length,
    redoCount: state.future.length,
    canUndo: state.past.length > 0,
    canRedo: state.future.length > 0,
  };
}

/**
 * Pure helper to apply an item update cleanly inside state & compute whether history should record.
 */
export function applyUndoableReplace(
  history: MessySpaceHistoryState,
  currentItems: CanvasItem[],
  nextItems: CanvasItem[],
  options: PushHistoryOptions = {}
): { history: MessySpaceHistoryState; items: CanvasItem[]; changed: boolean } {
  if (areCanvasItemListsEqual(currentItems, nextItems)) {
    return { history, items: currentItems, changed: false };
  }
  const nextHistory = pushHistorySnapshot(history, currentItems, options);
  return { history: nextHistory, items: nextItems, changed: true };
}
