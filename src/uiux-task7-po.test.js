import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync('src/po-page-polish.css', 'utf8');

describe('Task 7 PO CSS accessibility and scroll-perf', () => {
  it('defines focus-visible outlines, 44px delete targets, and horizontal overflow guard', () => {
    expect(css).toContain('.po-action-btn:focus-visible');
    expect(css).toContain('.po-hub-card-btn:focus-visible');
    expect(css).toMatch(/\.po-item-card\s+button\[aria-label="Hapus"\]\s*\{[^}]*min-width:\s*44px[^}]*min-height:\s*44px/s);
    expect(css).toMatch(/\.po-page\s*\{[^}]*overflow-x:\s*clip/s);
  });

  it('supports prefers-reduced-motion and disables ocean_glass card backdrop-filter', () => {
    expect(css).toMatch(/@media\s*\(prefers-reduced-motion:\s*reduce\)[\s\S]*transform:\s*none/);
    expect(css).toMatch(/html\[data-theme="ocean_glass"\]\s+\.po-item-card\s*\{[^}]*backdrop-filter:\s*none/s);
  });
});
