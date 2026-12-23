import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const css = await readFile(new URL('../src/components/MutasiHoldRiwayatPanel.css', import.meta.url), 'utf8');

test('Hold/Mutasi presentation is driven by canonical semantic theme tokens', () => {
  for (const token of [
    '--bg-elevated', '--bg-muted', '--field-bg', '--border',
    '--text-main', '--text-muted', '--accent', '--accent-strong',
    '--text-on-accent', '--status-warning-bg', '--status-danger-bg',
    '--status-safe-bg', '--status-neutral-bg', '--focus-visible',
  ]) assert.ok(css.includes(token), `missing semantic token ${token}`);
});

test('all three production themes have distinct Hold/Mutasi surface treatments', () => {
  for (const theme of ['soft_light', 'deep_ocean', 'graphite_titanium']) {
    assert.ok(css.includes(`html[data-theme="${theme}"] .hm-panel`), `missing ${theme} surface`);
  }
});

test('Hold/Mutasi controls retain accessible focus, touch targets and reduced-motion behavior', () => {
  assert.match(css, /\.hm-panel :is\(button, input, select\):focus-visible/);
  assert.match(css, /min-height:\s*44px/);
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
  assert.match(css, /@media\s*\(max-width:\s*600px\)/);
});

test('Hold/Mutasi status feedback has explicit semantic styling', () => {
  for (const type of ['error', 'success', 'warning']) {
    assert.ok(css.includes(`data-type="${type}"`), `missing ${type} feedback state`);
  }
});

const dashboardCss = await readFile(new URL('../src/components/MutationHistoryDashboard.css', import.meta.url), 'utf8');
const dashboardJsx = await readFile(new URL('../src/components/MutationHistoryDashboard.jsx', import.meta.url), 'utf8');

test('dedicated Hold and Mutation pages opt into isolated visual scope without changing routes or handlers', () => {
  assert.equal((dashboardJsx.match(/mh-dashboard mx-auto/g) || []).length, 2);
  assert.match(dashboardJsx, /import '\.\/MutationHistoryDashboard\.css';/);
  assert.match(dashboardCss, /html\[data-theme="soft_light"\] \.mh-dashboard/);
  assert.match(dashboardCss, /html\[data-theme="deep_ocean"\] \.mh-dashboard/);
  assert.match(dashboardCss, /html\[data-theme="graphite_titanium"\] \.mh-dashboard/);
});

test('Mutation dashboard maps surfaces, typography, controls and status colors to semantic theme tokens', () => {
  for (const token of ['--text-main', '--text-muted', '--bg-elevated', '--field-bg', '--border',
    '--accent', '--text-on-accent', '--status-warning-bg', '--status-safe-bg', '--status-danger-bg',
    '--status-neutral-bg', '--focus-visible']) {
    assert.ok(dashboardCss.includes(token), `missing semantic token ${token}`);
  }
  assert.match(dashboardCss, /min-height:\s*44px/);
  assert.match(dashboardCss, /prefers-reduced-motion:\s*reduce/);
});


const themeAuthority = await readFile(new URL('../src/uiux-theme-authority-2026.css', import.meta.url), 'utf8');
const themeHook = await readFile(new URL('../src/hooks/useTheme.jsx', import.meta.url), 'utf8');

test('three themes match the approved material identities, not legacy palette labels', () => {
  assert.match(themeAuthority, /FINAL APPROVED MATERIAL IDENTITY — SOFT LIGHT \/ SOFT CLAY/);
  assert.match(themeAuthority, /html\[data-theme="soft_light"\][\s\S]*?--surface-shadow:[^;]*inset/s);
  assert.match(themeAuthority, /html\[data-theme="deep_ocean"\] :is\(\.app-content,[\s\S]*?background: linear-gradient\(145deg,#15395E/i);
  assert.match(themeAuthority, /html\[data-theme="graphite_titanium"\][\s\S]*?border: 1px solid rgba\(224,190,121/);
  assert.match(themeHook, /label: 'Soft Light'[\s\S]*short: 'Soft Clay'/);
  assert.match(themeHook, /label: 'Deep Ocean'/);
  assert.match(themeHook, /label: 'Graphite Titanium'/);
});

test('each primary PWA page has a scoped responsive visual contract', () => {
  for (const selector of [
    '.dashboard-shell', '.sk-page', '.input-page', '.po-page', '.rw-page',
    '.settings-page', '.sq-page', '.notifications-page', '.login-page', '.mh-dashboard',
  ]) assert.ok(themeAuthority.includes(selector), `missing page treatment ${selector}`);
  assert.match(themeAuthority, /\.ai-rubee-hero/);
  assert.match(themeAuthority, /\[data-testid="agent-quick-actions"\]/);
  assert.match(themeAuthority, /@media \(max-width: 430px\)/);
  assert.match(themeAuthority, /prefers-reduced-motion: reduce/);
});

test('page-wide styling excludes the separate Back Warehouse application shell', async () => {
  const pageSystem = await readFile(new URL('../src/uiux-pages-2026.css', import.meta.url), 'utf8');
  assert.match(pageSystem, /:not\(\.back-app\)/);
});
