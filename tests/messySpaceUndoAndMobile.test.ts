import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { CanvasItem } from '../src/types/models';
import {
  applyUndoableReplace,
  breakHistoryCoalesce,
  createMessySpaceHistory,
  diffCanvasItems,
  dropLastSnapshotIfUnchanged,
  getHistoryCounts,
  pushHistorySnapshot,
  redoMessySpace,
  undoMessySpace,
} from '../src/services/messySpaceHistory';
import {
  createTapTracker,
  registerTouchTap,
  shouldCancelLongPress,
} from '../src/hooks/useTouchGestures';

let passed = 0;
let failed = 0;

function test(name: string, fn: () => void) {
  try {
    fn();
    passed += 1;
    console.log(`PASS: ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`FAIL: ${name}`);
    console.error(err);
  }
}

function makeItem(overrides: Partial<CanvasItem> & { id: string }): CanvasItem {
  return {
    spaceId: 'space_1',
    type: 'note',
    title: 'Note',
    content: '',
    tone: 'sand',
    x: 100,
    y: 120,
    width: 240,
    height: 180,
    zIndex: 1,
    createdAt: 1000,
    updatedAt: 1000,
    origin: 'user',
    ...overrides,
  };
}

// 1. Create -> Undo -> Redo
test('Create item can be undone and redone with exact IndexedDB diff', () => {
  let history = createMessySpaceHistory();
  let items: CanvasItem[] = [];

  const n1 = makeItem({ id: 'n1', title: 'First Idea', content: 'Hello' });
  history = pushHistorySnapshot(history, items, { label: 'create' });
  items = [...items, n1];

  assert.equal(getHistoryCounts(history).canUndo, true);
  assert.equal(getHistoryCounts(history).canRedo, false);

  const undone = undoMessySpace(history, items);
  assert.ok(undone);
  assert.equal(undone.items.length, 0);
  assert.deepEqual(undone.diff.toDeleteIds, ['n1']);
  assert.equal(undone.diff.toSave.length, 0);

  history = undone.state;
  items = undone.items;
  assert.equal(getHistoryCounts(history).canUndo, false);
  assert.equal(getHistoryCounts(history).canRedo, true);

  const redone = redoMessySpace(history, items);
  assert.ok(redone);
  assert.equal(redone.items.length, 1);
  assert.equal(redone.items[0].title, 'First Idea');
  assert.deepEqual(redone.diff.toSave.map((x) => x.id), ['n1']);
  assert.equal(redone.diff.toDeleteIds.length, 0);
});

// 2. Typing coalescing within 800ms
test('Rapid typing edits coalesce into one Undo step within window', () => {
  let history = createMessySpaceHistory();
  let items: CanvasItem[] = [makeItem({ id: 'n1', content: 'A' })];

  // Keystroke 1 at t=1000
  history = pushHistorySnapshot(history, items, { coalesceKey: 'edit:n1', now: 1000 });
  items = [makeItem({ id: 'n1', content: 'AB', updatedAt: 1000 })];

  // Keystroke 2 at t=1250
  history = pushHistorySnapshot(history, items, { coalesceKey: 'edit:n1', now: 1250 });
  items = [makeItem({ id: 'n1', content: 'ABC', updatedAt: 1250 })];

  // Keystroke 3 at t=1600
  history = pushHistorySnapshot(history, items, { coalesceKey: 'edit:n1', now: 1600 });
  items = [makeItem({ id: 'n1', content: 'ABCD', updatedAt: 1600 })];

  assert.equal(getHistoryCounts(history).undoCount, 1);

  const undone = undoMessySpace(history, items);
  assert.ok(undone);
  assert.equal(undone.items[0].content, 'A');

  const redone = redoMessySpace(undone.state, undone.items);
  assert.ok(redone);
  assert.equal(redone.items[0].content, 'ABCD');
});

// 3. Typing burst split after window or breakHistoryCoalesce
test('Typing edits split after coalesce window or explicit break', () => {
  let history = createMessySpaceHistory();
  let items: CanvasItem[] = [makeItem({ id: 'n1', content: '' })];

  history = pushHistorySnapshot(history, items, { coalesceKey: 'edit:n1', now: 1000 });
  items = [makeItem({ id: 'n1', content: 'First', updatedAt: 1000 })];

  // After 1500ms (>800ms) -> new Undo step
  history = pushHistorySnapshot(history, items, { coalesceKey: 'edit:n1', now: 2500 });
  items = [makeItem({ id: 'n1', content: 'First Second', updatedAt: 2500 })];

  // Break explicitly -> next edit immediately starts new step
  history = breakHistoryCoalesce(history);
  history = pushHistorySnapshot(history, items, { coalesceKey: 'edit:n1', now: 2600 });
  items = [makeItem({ id: 'n1', content: 'First Second Third', updatedAt: 2600 })];

  assert.equal(getHistoryCounts(history).undoCount, 3);
});

// 4. Delete & restore preserves Blob identity without copying binary data
test('Deleting and restoring an item preserves exact Blob object identity', () => {
  const blob = new Blob(['fake-image-bytes'], { type: 'image/png' });
  const imgItem = makeItem({
    id: 'img1',
    type: 'image',
    title: 'Sketch.png',
    blob,
    fileSize: blob.size,
  });

  let history = createMessySpaceHistory();
  let items: CanvasItem[] = [imgItem];

  history = pushHistorySnapshot(history, items, { label: 'delete' });
  items = [];

  const undone = undoMessySpace(history, items);
  assert.ok(undone);
  assert.equal(undone.items.length, 1);
  assert.strictEqual(undone.items[0].blob, blob);
  assert.strictEqual(undone.diff.toSave[0].blob, blob);
});

// 5. No-op drag/resize snapshot dropped cleanly
test('Unchanged interaction snapshot is dropped cleanly', () => {
  let history = createMessySpaceHistory();
  const items: CanvasItem[] = [makeItem({ id: 'n1', x: 50, y: 60 })];

  history = pushHistorySnapshot(history, items, { label: 'move' });
  assert.equal(getHistoryCounts(history).undoCount, 1);

  history = dropLastSnapshotIfUnchanged(history, items);
  assert.equal(getHistoryCounts(history).undoCount, 0);
});

// 6. Organization changes: move, resize, reorder zIndex, tone, pin, tags, move space
test('Multi-step organization changes undo and redo accurately', () => {
  let history = createMessySpaceHistory();
  let items: CanvasItem[] = [makeItem({ id: 'n1', tone: 'paper', zIndex: 1, isPinned: false, tags: [] })];

  const apply = (next: CanvasItem[], label: string) => {
    const res = applyUndoableReplace(history, items, next, { label });
    history = res.history;
    items = res.items;
  };

  apply([{ ...items[0], x: 300, y: 400 }], 'move');
  apply([{ ...items[0], width: 420, height: 310 }], 'resize');
  apply([{ ...items[0], zIndex: 9 }], 'reorder');
  apply([{ ...items[0], tone: 'sage' }], 'tone');
  apply([{ ...items[0], isPinned: true }], 'pin');
  apply([{ ...items[0], tags: ['design', 'draft'] }], 'tags');
  apply([{ ...items[0], spaceId: 'space_2' }], 'move_space');

  assert.equal(getHistoryCounts(history).undoCount, 7);

  // Undo move_space
  let step = undoMessySpace(history, items)!;
  history = step.state;
  items = step.items;
  assert.equal(items[0].spaceId, 'space_1');

  // Undo tags
  step = undoMessySpace(history, items)!;
  history = step.state;
  items = step.items;
  assert.deepEqual(items[0].tags, []);

  // Undo pin
  step = undoMessySpace(history, items)!;
  history = step.state;
  items = step.items;
  assert.equal(items[0].isPinned, false);

  // Redo pin
  step = redoMessySpace(history, items)!;
  history = step.state;
  items = step.items;
  assert.equal(items[0].isPinned, true);

  // New edit clears redo branch
  apply([{ ...items[0], tone: 'clay' }], 'tone_branch');
  assert.equal(getHistoryCounts(history).canRedo, false);
});

// 7. Max stack bound
test('History stack enforces maxSteps bound to prevent unbounded memory growth', () => {
  let history = createMessySpaceHistory(5);
  let items: CanvasItem[] = [makeItem({ id: 'n1', content: '0' })];

  for (let i = 1; i <= 12; i++) {
    history = pushHistorySnapshot(history, items, { now: i * 1000 });
    items = [makeItem({ id: 'n1', content: String(i) })];
  }

  assert.equal(getHistoryCounts(history).undoCount, 5);
  const oldest = undoMessySpace(history, items)!;
  assert.equal(oldest.items[0].content, '11');
});

// 8. diffCanvasItems detects added, modified, and deleted items accurately
test('diffCanvasItems accurately partitions toSave and toDeleteIds', () => {
  const a = makeItem({ id: 'a', title: 'Same' });
  const b = makeItem({ id: 'b', title: 'Before' });
  const c = makeItem({ id: 'c', title: 'Removed' });

  const b2 = { ...b, title: 'After' };
  const d = makeItem({ id: 'd', title: 'Added' });

  const diff = diffCanvasItems([a, b, c], [a, b2, d]);
  assert.deepEqual(diff.toSave.map((x) => x.id).sort(), ['b', 'd']);
  assert.deepEqual(diff.toDeleteIds, ['c']);
});

// 9. Touch double-tap detection helper
test('Touch double-tap triggers only on quick close taps on same target', () => {
  let tracker = createTapTracker();

  const t1 = registerTouchTap(tracker, 100, 200, 1000, 'card_1');
  assert.equal(t1.isDoubleTap, false);
  tracker = t1.next;

  const t2 = registerTouchTap(tracker, 108, 204, 1220, 'card_1');
  assert.equal(t2.isDoubleTap, true);

  // Slow tap (>320ms) should NOT trigger
  const slow1 = registerTouchTap(createTapTracker(), 100, 200, 1000, 'card_1');
  const slow2 = registerTouchTap(slow1.next, 102, 201, 1450, 'card_1');
  assert.equal(slow2.isDoubleTap, false);

  // Far tap (>18px) should NOT trigger
  const far1 = registerTouchTap(createTapTracker(), 100, 200, 1000, 'card_1');
  const far2 = registerTouchTap(far1.next, 140, 200, 1180, 'card_1');
  assert.equal(far2.isDoubleTap, false);

  // Different target should NOT trigger
  const diff1 = registerTouchTap(createTapTracker(), 100, 200, 1000, 'card_1');
  const diff2 = registerTouchTap(diff1.next, 101, 201, 1150, 'card_2');
  assert.equal(diff2.isDoubleTap, false);
});

// 10. Long-press scroll cancellation helper
test('Long-press cancels on scroll movement beyond threshold', () => {
  assert.equal(shouldCancelLongPress(100, 100, 105, 104), false);
  assert.equal(shouldCancelLongPress(100, 100, 100, 115), true);
  assert.equal(shouldCancelLongPress(100, 100, 112, 105), true);
});

// 11. Structural verification of mobile separation, keyboard-safe editors & Anti-AI gating
test('Component architecture preserves mobile/desktop separation, visualViewport handling & Anti-AI gating', () => {
  const root = process.cwd();
  const messySpaceSrc = fs.readFileSync(path.join(root, 'src/components/space/MessySpace.tsx'), 'utf8');
  const mobileEditorSrc = fs.readFileSync(path.join(root, 'src/components/space/MobileNoteEditor.tsx'), 'utf8');
  const mobileCanvasEditorSrc = fs.readFileSync(path.join(root, 'src/components/canvas/MobileCanvasElementEditor.tsx'), 'utf8');
  const canvasViewSrc = fs.readFileSync(path.join(root, 'src/components/canvas/CreativeCanvasView.tsx'), 'utf8');
  const canvasNodeSrc = fs.readFileSync(path.join(root, 'src/components/canvas/CanvasElementNode.tsx'), 'utf8');
  const zhCN = fs.readFileSync(path.join(root, 'src/i18n/zhCN.ts'), 'utf8');

  assert.match(messySpaceSrc, /md:hidden/);
  assert.match(messySpaceSrc, /hidden md:flex/);
  assert.match(messySpaceSrc, /MobileMessySpace/);
  assert.match(mobileEditorSrc, /visualViewport/);
  assert.match(mobileEditorSrc, /workspaceMode === 'ai'/);
  assert.match(mobileCanvasEditorSrc, /visualViewport/);
  assert.match(canvasViewSrc, /MobileCanvasElementEditor/);
  assert.match(canvasViewSrc, /allowTouchDrag/);
  assert.match(canvasNodeSrc, /useTouchGestures/);
  assert.match(canvasNodeSrc, /onRequestMobileEdit/);

  // Ensure newly added keys in zhCN.ts use Traditional Chinese (e.g. 復原, 搜尋, 釘選, 編輯)
  assert.match(zhCN, /undo:\s*'復原'/);
  assert.match(zhCN, /pin:\s*'釘選'/);
  assert.match(zhCN, /editElement:\s*'編輯'/);
  assert.match(zhCN, /searchPlaceholder:\s*'搜尋筆記、連結、文件或標籤⋯'/);
});

console.log(`\nSummary: ${passed} passed, ${failed} failed`);
if (failed > 0) {
  process.exit(1);
}
