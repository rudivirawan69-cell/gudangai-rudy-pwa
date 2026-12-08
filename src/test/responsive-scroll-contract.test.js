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
    // Tolerate optional whitespace after colon/comma in authored vs minified CSS.
    expect(dashboardCss).toMatch(/minmax\(\s*0\s*,\s*1fr\s*\)/);
    expect(dashboardCss).toMatch(/overflow-wrap\s*:\s*anywhere/i);
    expect(dashboardCss).toContain('dashboard-stock-comparison-grid');
    expect(dashboardCss).toMatch(
      /\.dashboard-stock-entity[^{]*\{[^}]*overflow-wrap\s*:\s*anywhere/i,
    );
  });
  it('keeps PO validation lists in document flow without transform containment', () => {
    expect(poCss).toMatch(/transform\s*:\s*none\s*!important/i);
    expect(poCss).toMatch(/contain\s*:\s*none\s*!important/i);
    expect(poCss).toMatch(/overflow\s*:\s*visible\s*!important/i);
  });
});
