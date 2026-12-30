import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { THEME_IDS, THEME_META } from './hooks/useTheme.jsx';

const designSystem = readFileSync(resolve(process.cwd(), 'src/uiux-design-system-2026.css'), 'utf8');
const themeAuthority = readFileSync(resolve(process.cwd(), 'src/uiux-theme-authority-2026.css'), 'utf8');
const manifest = readFileSync(resolve(process.cwd(), 'src/css-theme-imports.css'), 'utf8');
const entry = readFileSync(resolve(process.cwd(), 'src/main.jsx'), 'utf8');
const warehouseCss = readFileSync(resolve(process.cwd(), 'src/warehouse/warehouse-selector.css'), 'utf8');
const warehouseComponent = readFileSync(resolve(process.cwd(), 'src/warehouse/WarehouseSelector.jsx'), 'utf8');
const loginCss = readFileSync(resolve(process.cwd(), 'src/pages/login-page.css'), 'utf8');
const syncQueuePage = readFileSync(resolve(process.cwd(), 'src/pages/SyncQueuePage.jsx'), 'utf8');
const inputPage = readFileSync(resolve(process.cwd(), 'src/pages/InputPage.jsx'), 'utf8');

function themeBlock(id) {
  const match = themeAuthority.match(new RegExp('html\\[data-theme="' + id + '"\\]\\s*\\{([^}]+)\\}'));
  expect(match, `Missing design tokens for ${id}`).toBeTruthy();
  return match[1].trim();
}

function token(block, name) {
  const match = block.match(new RegExp('--' + name + ':\\s*([^;]+);'));
  expect(match, `Missing --${name}`).toBeTruthy();
  return match[1].trim();
}

function luminance(hex) {
  const channels = hex.match(/^#([a-f0-9]{6})$/i)?.[1];
  expect(channels, `Expected a solid hex color, got ${hex}`).toBeTruthy();
  const rgb = [0, 2, 4].map((offset) => parseInt(channels.slice(offset, offset + 2), 16) / 255);
  const linear = rgb.map((value) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

function contrast(foreground, background) {
  const values = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
  return (values[0] + 0.05) / (values[1] + 0.05);
}

describe('GudangAI unified UI theme system', () => {
  it('keeps the three existing theme IDs while presenting the approved theme identities', () => {
    expect(THEME_IDS).toEqual(['soft_light', 'deep_ocean', 'graphite_titanium']);
    expect(THEME_META.soft_light.label).toBe('Soft Light');
    expect(THEME_META.deep_ocean.label).toBe('Deep Ocean');
    expect(THEME_META.graphite_titanium.label).toBe('Graphite Titanium');
  });

  it.each([
    ['soft_light', 'Soft Light / Soft Clay'],
    ['deep_ocean', 'Deep Ocean'],
    ['graphite_titanium', 'Graphite Titanium'],
  ])('%s provides readable text, muted text and CTA contrast for %s', (id) => {
    const block = themeBlock(id);
    const surface = token(block, 'bg-elevated');
    const field = token(block, 'field-bg');
    const main = token(block, 'text-main');
    const muted = token(block, 'text-muted');
    const frontCta = token(block, 'choice-front-cta');
    const backCta = token(block, 'choice-back-cta');
    const frontText = token(block, 'choice-front-text');
    const backText = token(block, 'choice-back-text');
    expect(contrast(main, surface)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(muted, surface)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(main, field)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(muted, field)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(frontText, frontCta)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(backText, backCta)).toBeGreaterThanOrEqual(4.5);
  });


  it.each(THEME_IDS)('defines a distinct final material recipe for %s', (id) => {
    const block = themeBlock(id);
    expect(token(block, 'material-name')).toBeTruthy();
    expect(token(block, 'surface-shadow')).toContain('rgba(');
    expect(token(block, 'surface-edge')).toBeTruthy();
  });

  it('loads the consolidated stylesheet manifest exactly once from the app entry', () => {
    expect(entry.match(/css-theme-imports\.css/g)).toHaveLength(1);
    const entryCss = [...entry.matchAll(/import ['"]([^'"]+\.css)['"]/g)].map((match) => match[1]);
    expect(entryCss).toEqual(['./index.css', './ui-adaptive-device-layout.css', './css-theme-imports.css']);
    const imports = [...manifest.matchAll(/@import ["']([^"']+)["'];/g)].map((match) => match[1]);
    expect(new Set(imports).size).toBe(imports.length);
    expect(imports).toContain('./uiux-design-system-2026.css');
    expect(imports).toContain('./uiux-unified-3modes-2026.css');
    expect(imports).toContain('./uiux-theme-authority-2026.css');
    expect(imports).toContain('./uiux-professional-pages-2026.css');
    expect(imports.at(-1)).toBe('./uiux-remediation-contrast-2026-12-31.css');
  });

  it('keeps the warehouse selector single-column and the selector stylesheet structural', () => {
    expect(warehouseCss).toContain('grid-template-columns:minmax(0,1fr)');
    expect(warehouseCss).toContain('overflow-y:visible');
    expect(warehouseCss).toContain('min-height:48px');
    expect(designSystem).toContain('grid-template-columns:minmax(0,1fr)!important');
    expect(warehouseCss).toContain('.warehouse-choice-wrap');
    expect(warehouseCss).toContain('position:static');
    expect(warehouseComponent).toContain('className={`warehouse-choice-wrap warehouse-choice-wrap--${accent}`}');
    expect(warehouseComponent).toContain('<article className={`warehouse-choice warehouse-choice--${accent}`}>');
    expect(designSystem).toContain('.dashboard-stock-comparison .dashboard-stock-entity-cv');
    expect(designSystem).toContain('background:transparent!important');
    expect(warehouseCss).not.toMatch(/\.warehouse-choice__action\s*\{[^}]*bottom\s*:/s);
    expect(designSystem).toContain('--dashboard-cv-color:');
    expect(designSystem).toContain('--dashboard-pt-color:');
    const unifiedCss = readFileSync(resolve(process.cwd(), 'src/uiux-unified-3modes-2026.css'), 'utf8');
    expect(unifiedCss).toContain('.dashboard-stock-comparison .dashboard-stock-donut-center');
    expect(unifiedCss).toContain('color:var(--text-main)!important');
    expect(unifiedCss).toContain('.input-tx-btn.is-active');
    expect(unifiedCss).toContain('.pdf-review-row');
    expect(unifiedCss).toContain('.ai-rubee-hero');
    expect(unifiedCss).toContain('position:static!important');
    expect(unifiedCss).toContain('.warehouse-choice-wrap--front .warehouse-choice__action');
    expect(unifiedCss).toContain('.warehouse-choice-wrap--back .warehouse-choice__action');
    expect(unifiedCss).toContain('-webkit-text-fill-color:var(--choice-cta-text,#FFFFFF)!important');
    expect(unifiedCss).toContain('min-height:52px!important');
  });

  it('loads one final theme authority after every legacy stylesheet layer', () => {
    const authority = readFileSync(resolve(process.cwd(), 'src/uiux-theme-authority-2026.css'), 'utf8');
    const imports = [...manifest.matchAll(/@import [\"']([^\"']+)[\"'];/g)].map((match) => match[1]);
    expect(imports.filter((path) => path === './uiux-theme-authority-2026.css')).toHaveLength(1);
    expect(imports).toContain('./uiux-theme-authority-2026.css');
    expect(imports).toContain('./uiux-professional-pages-2026.css');
    expect(imports.at(-1)).toBe('./uiux-remediation-contrast-2026-12-31.css');
    expect(authority).toContain('html[data-theme] :is(.app-content,.page-content) :is(');
    expect(authority).toContain('.metric-value,.kpi-value,.stock-qty,.qty-value');
    expect(authority).toContain('.page-title,.page-kicker,.section-label,.section-title');
    expect(authority).toContain('.pdf-review-row');
    expect(authority).toContain('.ai-rubee-hero');
    expect(authority).toContain('.warehouse-choice');
  });


  it('applies the active elevated theme surface to Input cart rows without relying on wrapper classes', () => {
    const authority = readFileSync(resolve(process.cwd(), 'src/uiux-theme-authority-2026.css'), 'utf8');
    expect(authority).toContain('html[data-theme] .input-cart-row');
    expect(authority).toContain('background: var(--bg-elevated) !important;');
    expect(authority).toContain(':not(.input-cart-row):not(.sq-queue-item):has(',
      'The generic nested-card flattening rule must not erase the cart row surface.');
  });

  it('covers all supported page content roots', () => {
    expect(designSystem).toMatch(/\.app-content|\.page-content/);
  });

  it('keeps Soft Light aligned with the approved Soft Clay material palette', () => {
    const authority = readFileSync(resolve(process.cwd(), 'src/uiux-theme-authority-2026.css'), 'utf8');
    const marker = authority.indexOf('FINAL APPROVED MATERIAL IDENTITY — SOFT LIGHT / SOFT CLAY');
    const start = authority.indexOf('html[data-theme="soft_light"] {', marker);
    const end = authority.indexOf('}', start);
    const block = authority.slice(start, end);
    expect(token(block, 'bg-app')).toBe('#F2EEE9');
    expect(token(block, 'bg-elevated')).toBe('#F7F3EE');
    expect(token(block, 'accent')).toBe('#A86F58');
    expect(token(block, 'text-main')).toBe('#292B2A');
    expect(token(block, 'text-muted')).toBe('#555B57');
    expect(token(block, 'choice-front-cta')).toBe('#86533F');
    expect(token(block, 'choice-back-cta')).toBe('#526F5E');
  });

  it('keeps login layout responsive and reduced-motion aware', () => {
    expect(loginCss).toContain('height:clamp(218px,34vh,294px)');
    expect(loginCss).toContain('min-height:218px');
    expect(loginCss).toContain('background:transparent; border:0; border-radius:0; box-shadow:none;');
    expect(loginCss).toContain('@media(prefers-reduced-motion:reduce)');
    expect(designSystem).toContain('html[data-theme] .login-page');
    expect(designSystem).toContain('html[data-theme] .login-submit');
  });

  it('gives Soft Light readable Soft Clay surfaces and CTA contrast', () => {
    const authority = readFileSync(resolve(process.cwd(), 'src/uiux-theme-authority-2026.css'), 'utf8');
    const marker = authority.indexOf('FINAL APPROVED MATERIAL IDENTITY — SOFT LIGHT / SOFT CLAY');
    const start = authority.indexOf('html[data-theme="soft_light"] {', marker);
    const end = authority.indexOf('}', start);
    const block = authority.slice(start, end);
    const surface = token(block, 'bg-elevated');
    const page = token(block, 'bg-app');
    const main = token(block, 'text-main');
    const muted = token(block, 'text-muted');
    const strong = token(block, 'accent-strong');
    const front = token(block, 'choice-front-cta');
    const back = token(block, 'choice-back-cta');
    const white = '#FFFFFF';
    expect(token(block, 'accent')).toBe('#A86F58');
    expect(contrast(main, surface)).toBeGreaterThanOrEqual(7);
    expect(contrast(muted, surface)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(main, page)).toBeGreaterThanOrEqual(7);
    expect(contrast(white, strong)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(white, front)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(white, back)).toBeGreaterThanOrEqual(4.5);
  });

  it('isolates Soft Light relief and standalone Settings cards to soft_light only', () => {
    const authority = readFileSync(resolve(process.cwd(), 'src/uiux-theme-authority-2026.css'), 'utf8');
    const settings = readFileSync(resolve(process.cwd(), 'src/pages/SettingsPage.jsx'), 'utf8');
    expect(authority).toContain('html[data-theme="soft_light"] .settings-page');
    expect(authority).toContain('.settings-menu-list > .settings-menu-row');
    expect(authority).toContain('html[data-theme="soft_light"] :is(.app-content,.page-content) :is(');
    expect(authority).toContain('prefers-reduced-motion: reduce');
    expect(settings).toContain('className="settings-menu-list"');
    expect(settings).toContain('settings-theme-card');
    expect(settings).toContain('settings-auth-card');
    expect(authority).not.toContain('html[data-theme="deep_ocean"] .settings-page');
    expect(authority).not.toContain('html[data-theme="graphite_titanium"] .settings-page');
  });


  it('preserves the approved Navy Blue & White and Black & Gold core palettes', () => {
    const navy = themeBlock('deep_ocean');
    expect(token(navy, 'bg-app')).toBe('#07182E');
    expect(token(navy, 'accent')).toBe('#75BFFF');
    expect(token(navy, 'text-main')).toBe('#F4F8FF');
    expect(token(navy, 'text-muted')).toBe('#C3D7EB');
    expect(token(navy, 'choice-front-cta')).toBe('#1E5F93');
    expect(token(navy, 'choice-back-cta')).toBe('#1D6C75');

    const gold = themeBlock('graphite_titanium');
    expect(token(gold, 'bg-app')).toBe('#0D0E12');
    expect(token(gold, 'accent')).toBe('#D6A64C');
    expect(token(gold, 'text-main')).toBe('#FAF6EC');
    expect(token(gold, 'text-muted')).toBe('#D2C8B6');
    expect(token(gold, 'choice-front-cta')).toBe('#D6A64C');
    expect(token(gold, 'choice-back-cta')).toBe('#4B515C');
  });

  it('restores Soft Clay tokens after the legacy unified stylesheet cascade', () => {
    const authority = readFileSync(resolve(process.cwd(), 'src/uiux-theme-authority-2026.css'), 'utf8');
    const blockStart = authority.lastIndexOf('html[data-theme="soft_light"] {');
    const blockEnd = authority.indexOf('}', blockStart);
    expect(blockStart).toBeGreaterThanOrEqual(0);
    const block = authority.slice(blockStart, blockEnd);
    for (const declaration of [
      '--bg-app: #F2EEE9;',
      '--bg-elevated: #F7F3EE;',
      '--bg-muted: #EAE2D9;',
      '--field-bg: #F5F0EA;',
      '--text-main: #292B2A;',
      '--text-muted: #555B57;',
      '--accent: #A86F58;',
      '--accent-strong: #86533F;',
    ]) {
      expect(block).toContain(declaration);
    }
  });

  it('applies semantic theme surfaces and readable controls to synchronization and cart review in every mode', () => {
    const authority = readFileSync(resolve(process.cwd(), 'src/uiux-theme-authority-2026.css'), 'utf8');
    for (const selector of [
      '.sq-page .sq-queue-item',
      '.sq-page .sq-verify-panel',
      '.sq-page .sq-review-dialog',
      '.sq-page .sq-review-row',
      '.input-cart-row',
      '.input-cart-row .cart-item-name',
      '.input-cart-row .cart-item-qty',
      '.input-cart-row .cart-item-note',
      '.sq-page .sq-action--verify',
      '.sq-page .sq-action--danger',
      '.sq-page .sq-chip--neutral',
      '.sq-page .sq-chip--accent',
      '.sq-page .sq-item-date',
    ]) {
      expect(authority).toContain(selector);
    }
    for (const tokenName of [
      '--surface-glass-strong',
      '--surface-line',
      '--surface-shadow',
      '--status-safe-bg',
      '--status-safe-text',
      '--status-warning-bg',
      '--status-warning-text',
      '--status-danger-bg',
      '--status-danger-text',
      '--text-main',
      '--text-muted',
      '--field-bg',
    ]) {
      expect(authority).toContain(tokenName);
    }
    for (const hook of ['sq-queue-item', 'sq-verify-panel', 'sq-review-dialog', 'sq-review-row', 'sq-action--verify', 'sq-chip--neutral', 'sq-chip--accent', 'sq-item-date']) {
      expect(syncQueuePage).toContain(hook);
    }
    for (const hook of ['input-cart-row', 'cart-item-name', 'cart-item-qty', 'cart-item-note']) {
      expect(inputPage).toContain(hook);
    }
    expect(authority).toContain('main:is(.app-content,.page-content) .sq-page .sq-queue-item.sq-queue-item');
    expect(authority).toContain('main:is(.app-content,.page-content) .sq-page .sq-review-dialog.sq-review-dialog');
    expect(authority).toContain('main:is(.app-content,.page-content) .sq-page .sq-review-row.sq-review-row');
  });


});

describe('Theme-wide accessible interaction targets', () => {
  it('keeps shared page action controls at least 44px high in every theme', () => {
    const authority = readFileSync(resolve(process.cwd(), 'src/uiux-theme-authority-2026.css'), 'utf8');
    const marker = 'html[data-theme] :is(.dashboard-shell,.sk-page,.input-page,.po-page,.rw-page,.settings-page,.sq-page,.notifications-page,.mh-dashboard) :is(button,.btn-primary,.btn-secondary) {';
    const start = authority.indexOf(marker);
    expect(start, 'Shared page action target rule must exist').toBeGreaterThanOrEqual(0);
    const end = authority.indexOf('}', start);
    const rule = authority.slice(start, end);
    const minHeight = rule.match(/min-height:\s*(\d+)px/);
    expect(minHeight, 'Shared action controls must declare a minimum height').toBeTruthy();
    expect(Number(minHeight[1])).toBeGreaterThanOrEqual(44);
  });
});
describe('Task 3 shared navigation and selector accessibility', () => {
  it('keeps curved menu close button at least 44x44px', () => {
    const css = readFileSync(resolve(process.cwd(), 'src/components/curved-menu.css'), 'utf8');
    const marker = '.curved-menu__panel-head button {';
    const start = css.indexOf(marker);
    expect(start, 'CurvedMenu close button rule must exist').toBeGreaterThanOrEqual(0);
    const rule = css.slice(start, css.indexOf('}', start));
    const widthMatch = rule.match(/(?:min-)?width:\s*(\d+)px/);
    const heightMatch = rule.match(/(?:min-)?height:\s*(\d+)px/);
    expect(widthMatch, 'CurvedMenu close button must declare width').toBeTruthy();
    expect(heightMatch, 'CurvedMenu close button must declare height').toBeTruthy();
    expect(Number(widthMatch[1])).toBeGreaterThanOrEqual(44);
    expect(Number(heightMatch[1])).toBeGreaterThanOrEqual(44);
  });

  it('provides focus-visible styling for warehouse unavailable recovery button', () => {
    const css = readFileSync(resolve(process.cwd(), 'src/warehouse/warehouse-selector.css'), 'utf8');
    expect(css).toContain('.back-warehouse-unavailable button:focus-visible');
  });

  it('keeps CurvedMenu launcher aria-label synced, status role explicit, and restores focus on Escape', () => {
    const jsx = readFileSync(resolve(process.cwd(), 'src/components/CurvedMenu.jsx'), 'utf8');
    expect(jsx).toContain("aria-label={panelOpen ? 'Tutup navigasi' : 'Buka navigasi'}");
    expect(jsx).toContain('role="status"');
    expect(jsx).toContain('launcherRef.current?.focus()');
  });
});
