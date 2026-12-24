import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (path) => readFileSync(resolve(process.cwd(), path), 'utf8');
const themeCss = read('src/uiux-theme-authority-2026.css');
const pageCssPath = resolve(process.cwd(), 'src/uiux-professional-pages-2026.css');
const pageCss = existsSync(pageCssPath) ? readFileSync(pageCssPath, 'utf8') : '';

function themeBlock(id) {
  const match = themeCss.match(new RegExp('html\\[data-theme="' + id + '"\\]\\s*\\{([^}]+)\\}'));
  expect(match, `Missing final theme block for ${id}`).toBeTruthy();
  return match[1];
}

function token(block, name) {
  const match = block.match(new RegExp('--' + name + ':\\s*([^;]+);'));
  expect(match, `Missing --${name}`).toBeTruthy();
  return match[1].trim();
}

describe('GudangAI professional three-theme contract', () => {
  it('uses Soft Clay as the actual Soft Light palette and material', () => {
    const block = themeBlock('soft_light');
    expect(token(block, 'bg-app')).toBe('#F2EEE9');
    expect(token(block, 'bg-elevated')).toBe('#F7F3EE');
    expect(token(block, 'bg-muted')).toBe('#EAE2D9');
    expect(token(block, 'accent')).toBe('#A86F58');
    expect(token(block, 'accent-strong')).toBe('#86533F');
    expect(token(block, 'material-name')).toBe('soft-clay');
    expect(token(block, 'surface-shadow')).toMatch(/inset/);
  });

  it('uses a visibly layered navy and ice-blue depth system for Deep Ocean', () => {
    const block = themeBlock('deep_ocean');
    expect(token(block, 'bg-app')).toBe('#07182E');
    expect(token(block, 'bg-elevated')).toBe('#102B4B');
    expect(token(block, 'accent')).toBe('#75BFFF');
    expect(token(block, 'material-name')).toBe('layered-depth');
    expect((token(block, 'surface-shadow').match(/rgba\(/g) || [])).toHaveLength(3);
    expect(token(block, 'surface-highlight')).not.toBe(token(themeBlock('soft_light'), 'surface-highlight'));
  });

  it('uses graphite, titanium edges and gold contour depth for Graphite Titanium', () => {
    const block = themeBlock('graphite_titanium');
    expect(token(block, 'bg-app')).toBe('#0D0E12');
    expect(token(block, 'bg-elevated')).toBe('#1A1C22');
    expect(token(block, 'accent')).toBe('#D6A64C');
    expect(token(block, 'material-name')).toBe('graphite-titanium');
    expect(token(block, 'surface-edge')).toContain('214,166,76');
    expect(token(block, 'surface-shadow')).not.toBe(token(themeBlock('deep_ocean'), 'surface-shadow'));
  });

  it('removes the legacy Blue Pro palette from the final theme authority', () => {
    expect(themeCss).not.toMatch(/#E5EEFA|#155EEF|#142A45|#425A75|#174BC8|#F7FAFF/);
    const legacyTokens = read('src/uiux-design-system-2026.css');
    expect(legacyTokens).not.toMatch(/#E5EEFA|#155EEF|#142A45|#425A75|#174BC8|#F7FAFF|Blue Pro Glass/);
  });

  it('defines all three distinct material recipes in the final theme authority', () => {
    const recipes = ['soft-clay', 'layered-depth', 'graphite-titanium'];
    for (const recipe of recipes) expect(themeCss).toContain(`--material-name: ${recipe};`);
    expect(new Set(recipes.map((id) => token(themeBlock(
      id === 'soft-clay' ? 'soft_light' : id === 'layered-depth' ? 'deep_ocean' : 'graphite_titanium'
    ), 'surface-shadow'))).size).toBe(3);
  });

  it('has a page-composition system rather than only generic geometry tokens', () => {
    for (const selector of [
      '.ui-page-root', '.dashboard-shell', '.sk-page', '.input-page', '.po-page',
      '.rw-page', '.settings-page', '.sq-page', '.ai-page', '.notifications-page',
      '.mh-dashboard', '.hm-panel', '.login-page',
    ]) expect(pageCss).toContain(selector);
    expect(pageCss).toContain('grid-template-columns');
    expect(pageCss).toContain('data-theme="soft_light"');
    expect(pageCss).toContain('data-theme="deep_ocean"');
    expect(pageCss).toContain('data-theme="graphite_titanium"');
    expect(pageCss).toContain('.app-shell:not(.back-app):not(.back-app *):not(:has(.back-app))');
  });

  it('requires the professional page layer to load after the token authority', () => {
    const imports = read('src/css-theme-imports.css');
    expect(imports.lastIndexOf('uiux-theme-authority-2026.css')).toBeLessThan(
      imports.lastIndexOf('uiux-professional-pages-2026.css')
    );
  });

  it('marks every operational page root for scoped layout without changing page behavior', () => {
    const files = [
      ['src/pages/LoginPage.jsx', 'login-page'],
      ['src/warehouse/WarehouseSelector.jsx', 'warehouse-selector'],
      ['src/pages/DashboardPage.jsx', 'dashboard-shell'],
      ['src/pages/StokPage.jsx', 'sk-page'],
      ['src/pages/InputPage.jsx', 'input-page'],
      ['src/pages/POPage.jsx', 'po-page'],
      ['src/pages/RiwayatPage.jsx', 'rw-page'],
      ['src/pages/AIAssistantPage.jsx', 'ai-page'],
      ['src/pages/SettingsPage.jsx', 'settings-page'],
      ['src/pages/SyncQueuePage.jsx', 'sq-page'],
      ['src/pages/NotificationsPage.jsx', 'notifications-page'],
      ['src/components/MutationHistoryDashboard.jsx', 'mh-dashboard'],
    ];
    for (const [path, root] of files) {
      expect(read(path)).toMatch(new RegExp(root + '[^"]*ui-page-root|ui-page-root[^"]*' + root));
    }
  });
});
