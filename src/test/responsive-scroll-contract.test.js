import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const readCss = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const loginCss = readCss('../pages/login-page.css');
const warehouseCss = readCss('../warehouse/warehouse-selector.css');
const dashboardCss = readCss('../index.css');
const poCss = readCss('../po-page-polish.css');

describe('responsive and long-scroll CSS contracts', () => {
  it('uses dynamic viewport sizing and safe-area insets for standby pages', () => {
    expect(loginCss).toContain('100dvh');
    expect(loginCss).toContain('safe-area-inset-top');
    expect(warehouseCss).toContain('100dvh');
    expect(warehouseCss).toContain('safe-area-inset-bottom');
  });
  it('keeps stock comparison columns shrinkable and cards wrap-safe', () => {
    expect(dashboardCss).toContain('minmax(0,1fr)');
    expect(dashboardCss).toContain('overflow-wrap:anywhere');
    expect(dashboardCss).toContain('dashboard-stock-comparison-grid');
  });
  it('keeps PO validation lists in document flow without transform containment', () => {
    expect(poCss).toContain('transform:none!important');
    expect(poCss).toContain('contain:none!important');
    expect(poCss).toContain('overflow:visible!important');
  });
});
