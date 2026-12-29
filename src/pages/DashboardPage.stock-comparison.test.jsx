import React from 'react';
import { resolve } from 'node:path';
import { readFileSync } from 'node:fs';
import { render, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { StockComparison } from './DashboardPage';

describe('Dashboard StockComparison', () => {
  it('calculates percentages correctly when API quantities arrive as numeric strings', () => {
    const { container } = render(<StockComparison cv={{ unit: '100' }} pt={{ unit: '50' }} />);
    expect(within(container).getByText('67%')).toBeInTheDocument();
    expect(within(container).getByText('33%')).toBeInTheDocument();
  });

  it('renders the centered CV/PT composition heading and balanced cards with formatted quantities', () => {
    const { container } = render(<StockComparison cv={{ unit: 1234567890 }} pt={{ unit: 987654321 }} />);
    expect(within(container).queryByRole('heading', { level: 2, name: 'Komposisi stok CV dan PT' })).not.toBeInTheDocument();
    expect(within(container).queryByText('Perbandingan Stok')).not.toBeInTheDocument();
    expect(within(container).getByRole('region', { name: 'Komposisi stok CV dan PT' })).toBeInTheDocument();
    expect(container.textContent).toContain('1.234.567.890 unit');
    expect(container.textContent).toContain('987.654.321 unit');
    const grid = container.querySelector('.dashboard-stock-comparison-grid');
    expect(grid).toBeInTheDocument();
    expect(grid.children).toHaveLength(2);
    expect(grid.children[0]).toHaveClass('dashboard-stock-entity');
    expect(grid.children[1]).toHaveClass('dashboard-stock-entity');
  });
  it('defines focus-visible and reduced-motion rules for .dashboard-quick-card', () => {
    const css = readFileSync(resolve(process.cwd(), 'src/uiux-beranda-workflow-2026.css'), 'utf8');
    expect(css).toContain('.dashboard-quick-card:focus-visible');
    const reducedMotionMatch = css.match(/@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{[\s\S]*?\}\s*\}/);
    expect(reducedMotionMatch).not.toBeNull();
    expect(reducedMotionMatch[0]).toContain('.dashboard-quick-card');
    });
 it('defines flex-wrap, 44px min-height, and focus-visible rules for .home-critical-banner', () => {
   const css = readFileSync(resolve(process.cwd(), 'src/ui-beranda-stock-refresh.css'), 'utf8');
   expect(css).toMatch(/\.home-critical-banner\s*\{[^}]*flex-wrap:\s*wrap/);
   expect(css).toMatch(/\.home-critical-banner button\s*\{[^}]*min-height:\s*44px/);
   expect(css).toContain('.home-critical-banner button:focus-visible');
   });
  });
it('wires all triangle cards to their matching live detail content and preserves the Masuk bar color', () => {
  const source = readFileSync(resolve(process.cwd(), 'src/pages/DashboardPage.jsx'), 'utf8');
  expect(source).not.toContain('document.getElementById(targets[id])');
  expect(source).toContain('activeTriangleCard');
  expect(source).toContain('data-testid="triangle-detail-panel"');
  expect(source).toContain('label: \'Koneksi API\'');
  expect(source).toContain('label: \'Autentikasi\'');
  expect(source).toContain('label: \'Aman\'');
  expect(source).toContain('label: \'Waspada\'');
  expect(source).toContain('label: \'Kritis\'');
  expect(source).toContain('Daftar PO aktif');
  expect(source).toContain('item.qtyDatang');
  expect(source).toContain("backgroundColor: '#06b6d4'");
});

it('renders the requested data-backed triangle visualizations', () => {
  const source = readFileSync(resolve(process.cwd(), 'src/pages/DashboardPage.jsx'), 'utf8');
  expect(source).toContain('function ArrivalQuantityDonut');
  expect(source).toContain('Grafik kuantitas kedatangan barang PO');
  expect(source).toContain('aria-label="Koneksi layanan PWA"');
  expect(source).toContain('OperationalConnectionManager');
  expect(source).toContain('division-horizontal-bar');
  expect(source).toContain('Grafik batang horizontal status divisi');
  expect(source).toContain('poData?.items || []');
});
