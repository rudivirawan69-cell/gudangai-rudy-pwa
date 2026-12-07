import { describe, expect, it } from 'vitest';
import loginCss from '../pages/login-page.css?raw';
import warehouseCss from '../warehouse/warehouse-selector.css?raw';
import dashboardCss from '../index.css?raw';
import poCss from '../po-page-polish.css?raw';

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
