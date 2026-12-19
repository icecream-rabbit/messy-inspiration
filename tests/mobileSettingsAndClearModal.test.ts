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
const clearModalSrc = fs.readFileSync(
  path.join(root, 'src/components/settings/ClearDataModal.tsx'),
  'utf8'
);
const settingsViewSrc = fs.readFileSync(
  path.join(root, 'src/components/settings/SettingsView.tsx'),
  'utf8'
);
const dataSectionSrc = fs.readFileSync(
  path.join(root, 'src/components/settings/DataManagementSection.tsx'),
  'utf8'
);

test('ClearDataModal syncs overlay height/top with visualViewport and uses 100dvh', () => {
  assert.match(clearModalSrc, /window\.visualViewport/);
  assert.match(clearModalSrc, /addEventListener\('resize', updateViewport\)/);
  assert.match(clearModalSrc, /addEventListener\('scroll', updateViewport\)/);
  assert.match(clearModalSrc, /h-\[100dvh\]/);
  assert.match(clearModalSrc, /sm:max-h-\[90dvh\]/);
  assert.doesNotMatch(clearModalSrc, /max-h-\[90vh\]/);
});

test('ClearDataModal clips outer shell and makes only inner body scrollable', () => {
  assert.match(
    clearModalSrc,
    /max-h-full sm:max-h-\[90dvh\] overflow-hidden rounded-2xl[\s\S]*flex flex-col/
  );
  assert.match(
    clearModalSrc,
    /ref=\{bodyRef\}\s+className="flex-1 min-h-0 overflow-y-auto overscroll-contain/
  );
});

test('ClearDataModal pins header and footer with safe-area bottom inset and non-wrapping action row', () => {
  assert.match(clearModalSrc, /\{\/\* Header \*\/\}\s+<div className="shrink-0/);
  assert.match(
    clearModalSrc,
    /\{\/\* Footer \*\/\}\s+<div className="shrink-0 flex items-center justify-between gap-2\.5[\s\S]*pb-\[max\(0\.75rem,env\(safe-area-inset-bottom\)\)\]/
  );
  assert.doesNotMatch(clearModalSrc, /\{\/\* Footer \*\/\}\s+<div className="[^"]*flex-wrap/);
});

test('ClearDataModal keeps full confirmation safeguards and readable destructive label', () => {
  assert.match(clearModalSrc, /FULL_CLEAR_CONFIRM_PHRASE = 'CLEAR ALL DATA'/);
  assert.match(clearModalSrc, /setStep\('confirm'\)/);
  assert.match(clearModalSrc, /handleQuickBackup/);
  assert.match(clearModalSrc, /disabled=\{busy \|\| \(mode === 'all' && !modeBPhraseValid\)\}/);
  assert.match(clearModalSrc, /min-h-\[44px\] sm:min-h-0/);
  assert.doesNotMatch(clearModalSrc, /<span className="truncate[^"]*">\s*\{busy/);
});

test('ClearDataModal resets body scroll on step change and scrolls phrase input into view on focus', () => {
  assert.match(clearModalSrc, /bodyRef\.current\.scrollTop = 0/);
  assert.match(clearModalSrc, /scrollIntoView\(\{ block: 'center', behavior: 'smooth' \}\)/);
});

test('SettingsView uses compact single-row horizontally scrollable tabs on mobile and preserves desktop wrap', () => {
  assert.match(settingsViewSrc, /flex flex-nowrap sm:flex-wrap/);
  assert.match(settingsViewSrc, /overflow-x-auto sm:overflow-visible/);
  assert.match(settingsViewSrc, /whitespace-nowrap shrink-0/);
  assert.match(settingsViewSrc, /line-clamp-2 sm:line-clamp-none/);
});

test('DataManagementSection provides mobile-only jump links and safely separated Clear Data card', () => {
  assert.match(dataSectionSrc, /md:hidden flex flex-nowrap items-center gap-1\.5 overflow-x-auto/);
  assert.match(dataSectionSrc, /scrollToDataSection\('data-section-clear'\)/);
  assert.match(dataSectionSrc, /id="data-section-storage"/);
  assert.match(dataSectionSrc, /id="data-section-sync"/);
  assert.match(dataSectionSrc, /id="data-section-import"/);
  assert.match(dataSectionSrc, /id="data-section-export"/);
  assert.match(dataSectionSrc, /id="data-section-clear"/);
  assert.match(dataSectionSrc, /grid-cols-3 lg:grid-cols-4 gap-2 sm:gap-3/);
  // Opening Clear Data section still opens the guarded modal — never deletes directly
  assert.match(dataSectionSrc, /setClearModalOpen\(true\)/);
  assert.match(dataSectionSrc, /<ClearDataModal/);
});

console.log(`\nSummary: ${passed} passed, ${failed} failed`);
if (failed > 0) {
  process.exit(1);
}
