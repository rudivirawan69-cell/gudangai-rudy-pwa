import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

describe('PO operator cards and FRONT Agent workspace parity', () => {
  it('opens FRONT Agent in the same fullscreen shell used by BACK', () => {
    const app = read('../App.jsx');
    const back = read('../warehouse/BackWarehouseApp.jsx');
    const css = read('../index.css');
    expect(app).toContain("tab === 'ai' ? 'rubee-back-agent-overlay'");
    expect(app).toContain('rubee-back-agent-close');
    expect(app).toContain("tab !== 'ai' && <AppHeader");
    expect(app).toContain("tab !== 'ai' && <CurvedMenu");
    expect(back).toContain('className="rubee-back-agent-overlay"');
    expect(back).toContain('warehouseId="BACK"');
    expect(css).toContain('.rubee-back-agent-overlay{position:fixed;inset:0');
  });

  it('keeps FRONT Agent data context and permissions warehouse-specific', () => {
    const app = read('../App.jsx');
    const agent = read('../pages/AIAssistantPage.jsx');
    expect(app).toContain('warehouseId="FRONT"');
    expect(agent).toContain('warehouseId: String(warehouseId || \'FRONT\').toUpperCase()');
    expect(agent).toContain("permissions: 'read_only'");
  });

  it('renders a separate theme-token PO card per item without touching PO writes', () => {
    const po = read('../pages/POPage.jsx');
    const css = read('../index.css');
    expect(po).toContain('po-recommendation-item-card');
    expect(po).toContain('po-item-code');
    expect(css).toContain('.po-item-list > .po-recommendation-item-card');
    expect(css).toContain('background: var(--ux-panel)');
    expect(po).toContain('submitPO({ items, tanggal: poDate');
  });
});
