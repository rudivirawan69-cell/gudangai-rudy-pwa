import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const assistant = readFileSync('src/pages/AIAssistantPage.jsx', 'utf8');
const smoke = readFileSync('scripts/smoke-pwa-pages.mjs', 'utf8');
const theme = readFileSync('src/uiux-professional-pages-2026.css', 'utf8');

test('Agent page uses compact mobile spacing without changing chat behavior', () => {
  assert.match(assistant, /paddingBottom:\s*'1rem'/);
  assert.match(assistant, /gap:\s*heroCompact\s*\?\s*'2px'\s*:\s*'10px'/);
  assert.match(assistant, /data-testid="rubee-hero"/);
});

test('responsive smoke validates normal queue dispatch without obsolete preflight UI', () => {
  assert.match(smoke, /A verified Input handoff must dispatch the existing safe sync pipeline automatically/);
  assert.match(smoke, /transactionWriteCalls,\s*1/);
  assert.doesNotMatch(smoke, /Proses antrean — preflight & verifikasi otomatis/);
  assert.doesNotMatch(smoke, /preflight & verifikasi otomatis/);
});

test('approved three-theme UI-UX Pro Max foundation remains installed', () => {
  for (const themeName of ['soft_light', 'deep_ocean', 'graphite_titanium']) {
    assert.match(theme, new RegExp('data-theme="' + themeName + '"'));
  }
  assert.equal(existsSync('.agents/skills/ui-ux-pro-max/SKILL.md'), true);
});
