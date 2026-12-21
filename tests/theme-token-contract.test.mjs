import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const foundation = readFileSync(new URL('../src/uiux-foundation-2026.css', import.meta.url), 'utf8');
const authority = readFileSync(new URL('../src/uiux-theme-authority-2026.css', import.meta.url), 'utf8');

const themeIds = ['soft_light', 'deep_ocean', 'graphite_titanium'];
const geometryTokens = [
  '--ui-page-gutter-inline',
  '--ui-page-gutter-block',
  '--ui-space-1',
  '--ui-space-2',
  '--ui-space-3',
  '--ui-space-4',
  '--ui-space-6',
  '--ui-space-8',
  '--ui-space-10',
  '--ui-space-12',
  '--ui-font-body',
  '--ui-font-size-xs',
  '--ui-font-size-sm',
  '--ui-font-size-base',
  '--ui-font-size-lg',
  '--ui-font-size-xl',
  '--ui-radius-control',
  '--ui-radius-card',
  '--ui-radius-panel',
  '--ui-border-width',
  '--ui-focus-width',
  '--ui-focus-offset',
  '--ui-motion-fast',
  '--ui-motion-standard',
  '--ui-motion-ease',
  '--ui-backdrop-blur',
];

function blockFor(css, selector) {
  const start = css.indexOf(selector);
  assert.notEqual(start, -1, `Missing selector: ${selector}`);
  const open = css.indexOf('{', start);
  let depth = 0;
  for (let i = open; i < css.length; i += 1) {
    if (css[i] === '{') depth += 1;
    if (css[i] === '}') {
      depth -= 1;
      if (depth === 0) return css.slice(open + 1, i);
    }
  }
  assert.fail(`Unclosed CSS block: ${selector}`);
}

function declarations(block) {
  return Object.fromEntries(
    [...block.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map(([, key, value]) => [key, value.trim()]),
  );
}

function parseColor(value) {
  const match = value.match(/^#([\da-f]{3}|[\da-f]{6})$/i);
  if (!match) return null;
  const hex = match[1].length === 3 ? [...match[1]].map((x) => x + x).join('') : match[1];
  return [0, 2, 4].map((offset) => Number.parseInt(hex.slice(offset, offset + 2), 16) / 255);
}

function luminance(rgb) {
  const channels = rgb.map((value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function contrastRatio(foreground, background) {
  const fg = parseColor(foreground);
  const bg = parseColor(background);
  assert.ok(fg, `Expected opaque hex foreground, got ${foreground}`);
  assert.ok(bg, `Expected opaque hex background, got ${background}`);
  const values = [luminance(fg), luminance(bg)].sort((a, b) => b - a);
  return (values[0] + 0.05) / (values[1] + 0.05);
}

test('canonical foundation defines the shared geometry contract', () => {
  const root = declarations(blockFor(foundation, ':root'));
  for (const token of geometryTokens) {
    assert.ok(root[token], `Missing shared geometry token ${token}`);
  }
  for (const theme of themeIds) {
    assert.ok(authority.includes(`html[data-theme="${theme}"]`), `Missing canonical theme scope ${theme}`);
  }
});

test('geometry tokens are not redefined inside individual theme scopes', () => {
  for (const theme of themeIds) {
    const themeBlock = declarations(blockFor(authority, `html[data-theme="${theme}"]`));
    for (const token of geometryTokens) {
      assert.equal(themeBlock[token], undefined, `${token} must remain theme-invariant in ${theme}`);
    }
  }
});

test('all themes provide readable body text on their primary surfaces', () => {
  for (const theme of themeIds) {
    const values = declarations(blockFor(authority, `html[data-theme="${theme}"]`));
    for (const token of ['--text-main', '--text-muted', '--bg-app', '--bg-elevated', '--bg-muted', '--field-bg']) {
      assert.ok(values[token], `${theme} is missing ${token}`);
    }
    for (const foreground of ['--text-main', '--text-muted']) {
      for (const background of ['--bg-app', '--bg-elevated', '--bg-muted', '--field-bg']) {
        const ratio = contrastRatio(values[foreground], values[background]);
        assert.ok(ratio >= 4.5, `${theme} ${foreground} on ${background} is ${ratio.toFixed(2)}:1 (minimum 4.5:1)`);
      }
    }
  }
});


test('shared surface primitives are opt-in, theme-aware and isolated from Gudang Belakang', () => {
  const surfaces = readFileSync(new URL('../src/uiux-surfaces-2026.css', import.meta.url), 'utf8');
  const imports = readFileSync(new URL('../src/css-theme-imports.css', import.meta.url), 'utf8');
  for (const primitive of [
    '.ui-surface-open', '.ui-surface-bento', '.ui-surface-capsule',
    '.ui-surface-ledger', '.ui-surface-tray', '.ui-surface-glass', '.ui-surface-stage',
  ]) {
    assert.ok(surfaces.includes(primitive), `Missing shared surface primitive ${primitive}`);
  }
  assert.doesNotMatch(surfaces, /!important/i, 'New shared surface rules must not use !important');
  assert.match(surfaces, /@supports\s*\(\(backdrop-filter:/, 'Glass surface needs a feature-query fallback');
  assert.match(surfaces, /:not\(\.back-app\):not\(\.back-app \*\)/, 'Surface roots must exclude Gudang Belakang');
  assert.match(surfaces, /:not\(\.back-app \*\)/, 'Surface descendants must exclude Gudang Belakang');
  const foundationIndex = imports.indexOf('@import "./uiux-foundation-2026.css";');
  const surfacesIndex = imports.indexOf('@import "./uiux-surfaces-2026.css";');
  const pagesIndex = imports.indexOf('@import "./uiux-page-system-2026.css";');
  const authorityIndex = imports.indexOf('@import "./uiux-theme-authority-2026.css";');
  assert.ok(foundationIndex >= 0 && foundationIndex < surfacesIndex, 'Foundation must precede shared surfaces');
  assert.ok(surfacesIndex < pagesIndex, 'Shared surfaces must precede page styles');
  assert.ok(pagesIndex < authorityIndex, 'Final theme authority must remain after page styles');
  assert.doesNotMatch(surfaces, /^:root\s*\{/m, 'Surface tokens must not leak globally through :root');
});


test('Task 4 responsive page foundation is scoped, content-driven, and imported before theme authority', () => {
  const responsive = readFileSync(new URL('../src/uiux-pages-2026.css', import.meta.url), 'utf8');
  const imports = readFileSync(new URL('../src/css-theme-imports.css', import.meta.url), 'utf8');
  assert.match(responsive, /\.app-shell:not\(\.back-app\) \.page-content/);
  assert.match(responsive, /height:\s*auto/);
  assert.match(responsive, /min-width:\s*0/);
  assert.match(responsive, /overflow-x:\s*auto/);
  for (const breakpoint of ['430px', '431px', '767px', '768px', '1023px', '1024px']) {
    assert.ok(responsive.includes(breakpoint), `Missing responsive breakpoint ${breakpoint}`);
  }
  assert.doesNotMatch(responsive, /(^|\n)\s*(html|body|#root|\.app-top-header|\.nav-bar)\s*[{,]/);
  assert.doesNotMatch(responsive, /!important/i);
  const responsiveIndex = imports.indexOf('@import "./uiux-pages-2026.css";');
  const authorityIndex = imports.indexOf('@import "./uiux-theme-authority-2026.css";');
  assert.ok(responsiveIndex >= 0 && responsiveIndex < authorityIndex, 'Responsive page foundation must load before final theme authority');
});
