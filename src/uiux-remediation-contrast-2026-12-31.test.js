import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

describe('GudangAI visual remediation 31 Dec 2026', () => {
  const css = read('./uiux-remediation-contrast-2026-12-31.css');
  const imports = read('./css-theme-imports.css');
  const poPage = read('./pages/POPage.jsx');
  const donut = read('./components/DonutPO.jsx');
  const queue = read('./pages/SyncQueuePage.jsx');
  const warehouse = read('./warehouse/WarehouseSelector.jsx');
  const agent = read('./pages/AIAssistantPage.jsx');

  it('loads one final scoped remediation layer without adding !important overrides', () => {
    expect(imports.trim().endsWith('@import "./uiux-remediation-contrast-2026-12-31.css";')).toBe(true);
    expect(css).not.toContain('!important');
  });

  it('defines high-contrast CTA tokens for all three themes and both warehouse choices', () => {
    for (const theme of ['soft_light', 'deep_ocean', 'graphite_titanium']) {
      expect(css).toContain(`html[data-theme="${theme}"] .warehouse-selector .warehouse-choice-wrap--front`);
      expect(css).toContain(`html[data-theme="${theme}"] .warehouse-selector .warehouse-choice-wrap--back`);
    }
    expect(warehouse).toContain('className={`warehouse-choice-wrap warehouse-choice-wrap--${accent}`}');
  });

  it('uses actual sync queue selectors and does not target button text as a class', () => {
    expect(queue).toContain('sq-action--verify');
    expect(css).toContain('.sq-page .sq-item');
    expect(css).toContain('.sq-item-qty-value');
    expect(css).not.toContain('button[class*="Verifikasi"]');
    expect(css).not.toContain('button[class*="Proses antrian"]');
  });

  it('shows PO quantity, unit and size from the existing item object without changing submission handlers', () => {
    expect(poPage).toContain('qty-line');
    expect(poPage).toContain("item.satuan || 'Pack'");
    expect(poPage).toContain('item.size');
    expect(poPage).toContain('Kebutuhan: {qty}');
  });

  it('keeps PO donut center and labels theme-aware while preserving status segments', () => {
    expect(donut).toContain('var(--border, #e8eff0)');
    expect(donut).toContain('var(--text-main)');
    expect(donut).toContain('status-po-legend');
    expect(donut).toContain('po-seg-selesai');
    expect(donut).toContain('po-seg-sebagian');
    expect(donut).toContain('po-seg-menunggu');
  });

  it('retains the existing Rubee composer camera and file controls', () => {
    expect(agent).toContain('data-testid="rubee-composer"');
    expect(agent).toContain('Ambil foto dokumen atau barang');
    expect(agent).toContain('Lampirkan foto atau PDF');
    expect(agent).toContain('sticky bottom-0');
    expect(css).toContain('env(safe-area-inset-bottom');
  });
});
