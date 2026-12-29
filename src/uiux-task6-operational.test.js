import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const readCss = (relativePath) =>
  readFileSync(new URL(relativePath, import.meta.url), 'utf8');

describe('Task 6 operational screens CSS accessibility', () => {
  it('stok.css defines focus-visible states and 44px minimum action targets', () => {
    const css = readCss('./pages/stok.css');
    expect(css).toContain('.sk-search input:focus-visible');
    expect(css).toContain('.sk-refresh:focus-visible');
    expect(css).toContain('.sk-search button:focus-visible');
    expect(css).toContain('.sk-seg button:focus-visible');
    expect(css).toContain('.sk-chips button:focus-visible');
    expect(css).toContain('.sk-div-chips button:focus-visible');
    expect(css).toContain('.sk-status-chips button:focus-visible');
    expect(css).toContain('.sk-share-outline:focus-visible');
    expect(css).toContain('min-height: 44px;');
    expect(css).toContain('min-width: 44px;');
  });

  it('riwayat.css defines focus-visible, reduced-motion, and 44px action targets', () => {
    const css = readCss('./pages/riwayat.css');
    expect(css).toContain('.rw-btn-ghost:focus-visible');
    expect(css).toContain('.rw-btn-queue:focus-visible');
    expect(css).toContain('.rw-btn-export:focus-visible');
    expect(css).toContain('.rw-chips button:focus-visible');
    expect(css).toContain('.rw-day-head:focus-visible');
    expect(css).toContain('min-height: 44px;');
    expect(css).toContain('@media (prefers-reduced-motion: reduce)');
    expect(css).toContain('.rw-day-chevron');
  });

  it('ui-input-transaction-cards.css defines focus-visible and reduced-motion coverage', () => {
    const css = readCss('./ui-input-transaction-cards.css');
    expect(css).toContain('.input-date-field:focus-visible');
    expect(css).toContain('.input-notification-btn:focus-visible');
    expect(css).toContain('.input-date-field:focus-within');
    expect(css).toContain('@media (prefers-reduced-motion: reduce)');
  });
});
