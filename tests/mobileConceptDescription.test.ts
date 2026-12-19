import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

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

const root = process.cwd();
const autoBodySrc = fs.readFileSync(
  path.join(root, 'src/components/preview/AutoWrapBodyField.tsx'),
  'utf8'
);
const previewSrc = fs.readFileSync(
  path.join(root, 'src/components/preview/CreativePreviewView.tsx'),
  'utf8'
);
const summarySrc = fs.readFileSync(
  path.join(root, 'src/components/preview/CreativeAiSummaryMode.tsx'),
  'utf8'
);
const demoSrc = fs.readFileSync(
  path.join(root, 'src/services/demoData.ts'),
  'utf8'
);

const expectedDescription =
  'A story concept set in a harbor town wrapped in mist and sea wind most of the year. Rather than grand adventures or rigid magic systems, it follows people carrying unfinished pasts as they cross paths in the quiet, unhurried gaps of time.';

test('Original Current Creative Concept description in demoData is unchanged', () => {
  assert.ok(demoSrc.includes(expectedDescription));
});

test('Shared AutoWrapBodyField grows dynamically with borderY, ResizeObserver, resize, and font load', () => {
  assert.match(autoBodySrc, /el\.style\.height = 'auto'/);
  assert.match(autoBodySrc, /borderTopWidth/);
  assert.match(autoBodySrc, /borderBottomWidth/);
  assert.match(autoBodySrc, /el\.scrollHeight \+ borderY/);
  assert.match(autoBodySrc, /useLayoutEffect/);
  assert.match(autoBodySrc, /ResizeObserver/);
  assert.match(autoBodySrc, /window\.addEventListener\('resize', syncHeight\)/);
  assert.match(autoBodySrc, /document\.fonts\?\.ready/);
  assert.match(autoBodySrc, /break-words wrap-anywhere \[writing-mode:horizontal-tb\]/);
  // Must never strip newlines, impose character limits, or intercept Enter
  assert.doesNotMatch(autoBodySrc, /replace\(\/\\r\?\\n\/g/);
  assert.doesNotMatch(autoBodySrc, /maxLength/);
  assert.doesNotMatch(autoBodySrc, /onKeyDown/);
});

test('Zero fixed raw <textarea> elements remain in CreativePreviewView or CreativeAiSummaryMode', () => {
  const previewTextareas = (previewSrc.match(/<textarea\b/g) ?? []).length;
  const summaryTextareas = (summarySrc.match(/<textarea\b/g) ?? []).length;
  // Only AutoWrapTitleField in CreativePreviewView and AutoWrapSummaryTitleInput in CreativeAiSummaryMode
  assert.equal(previewTextareas, 1, 'CreativePreviewView should only have AutoWrapTitleField <textarea>');
  assert.equal(summaryTextareas, 1, 'CreativeAiSummaryMode should only have AutoWrapSummaryTitleInput <textarea>');
});

test('All Creative Preview content fields use AutoWrapBodyField or AutoWrapTitleField', () => {
  const bodyMatches = (previewSrc.match(/<AutoWrapBodyField\b/g) ?? []).length;
  // conceptSummary, frag.summary, establishedItems, undecidedItems, customSections.content, openQuestions
  assert.equal(bodyMatches, 6, 'All 6 body areas in CreativePreviewView must use AutoWrapBodyField');
  const titleMatches = (previewSrc.match(/<AutoWrapTitleField\b/g) ?? []).length;
  // conceptTitle, frag.name, customSections.title
  assert.equal(titleMatches, 3, 'All 3 title fields in CreativePreviewView must use AutoWrapTitleField');
  // AI Summary statement editor
  assert.match(summarySrc, /<AutoWrapBodyField\b[\s\S]*?value=\{stmt\.text\}/);
});

test('Creative Preview cards, captions, templates, and links never clip on mobile or tablet (< lg)', () => {
  // No bare (non-lg:) line-clamp or max-h-28 overflow-hidden in CreativePreviewView
  assert.doesNotMatch(previewSrc, /(?<!lg:)line-clamp-\d+/);
  assert.doesNotMatch(previewSrc, /(?<!lg:)max-h-28\b/);
  assert.match(previewSrc, /whitespace-pre-wrap break-words wrap-anywhere lg:max-h-28 lg:overflow-y-auto/);
  assert.match(previewSrc, /whitespace-pre-wrap break-words wrap-anywhere lg:line-clamp-2/);
  // Personal template title and album non-image material links wrap below lg
  assert.match(previewSrc, /break-words wrap-anywhere lg:truncate/);
  assert.match(previewSrc, /break-words wrap-anywhere leading-snug lg:truncate/);
});

test('Title auto-grow components include borderY height math and wrap-anywhere', () => {
  assert.match(previewSrc, /borderTopWidth/);
  assert.match(previewSrc, /borderBottomWidth/);
  assert.match(summarySrc, /borderTopWidth/);
  assert.match(summarySrc, /borderBottomWidth/);
  assert.match(summarySrc, /break-words wrap-anywhere \[writing-mode:horizontal-tb\]/);
});

console.log(`\nSummary: ${passed} passed, ${failed} failed`);
if (failed > 0) {
  process.exit(1);
}
