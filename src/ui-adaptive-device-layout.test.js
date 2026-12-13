import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const css = readFileSync(resolve(process.cwd(), 'src/ui-adaptive-device-layout.css'), 'utf8');
const menu = readFileSync(resolve(process.cwd(), 'src/components/CurvedMenu.jsx'), 'utf8');
const back = readFileSync(resolve(process.cwd(), 'src/warehouse/BackWarehouseApp.jsx'), 'utf8');

describe('adaptive PWA device layout', () => {
  it('keeps the desktop breakpoint isolated from mobile and tablet layouts', () => {
    expect(css).toContain('@media (min-width: 1100px)');
    expect(css).toContain('.app-shell:has(.curved-menu[data-desktop="true"])');
    expect(css).toContain('.curved-menu[data-desktop="true"] .curved-menu__panel');
    expect(css).toContain('inset: 16px 14px 16px auto');
    expect(css).toContain('grid-template-columns: minmax(0,1fr)');
  });

  it('detects desktop changes at runtime without changing navigation destinations', () => {
    expect(menu).toContain("window.matchMedia('(min-width: 1100px)')");
    expect(menu).toContain('const panelOpen = desktopMode || open');
    for (const destination of ['dashboard', 'stok', 'input', 'po', 'ai', 'riwayat', 'sync', 'notifications', 'settings']) {
      expect(menu).toContain(`id: '${destination}'`);
    }
  });

  it('keeps Gudang Belakang pages and their isolated transaction API intact', () => {
    for (const tab of ['home', 'transaction', 'stock', 'history']) {
      expect(back).toContain(`tab === '${tab}'`);
    }
    expect(back).toContain('createBackApi');
    expect(back).toContain('gudangai_back_transaction_draft_v1');
    expect(back).toContain('getApi().submitTransaction');
  });

  it('provides a right-side desktop navigation rail for Gudang Belakang', () => {
    expect(css).toContain('.back-tabs');
    expect(css).toContain('right: 20px');
    expect(css).toContain('flex-direction: column');
    expect(css).toContain('.back-main');
  });
});
