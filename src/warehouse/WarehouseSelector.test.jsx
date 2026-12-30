import React from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import WarehouseSelector from './WarehouseSelector';

afterEach(() => cleanup());

describe('WarehouseSelector', () => {
  it('keeps the brand and renders only a scene plus one action in each warehouse card', () => {
    render(<WarehouseSelector onSelect={() => {}} />);
    expect(screen.getByText('GUDANG69_PRODIS')).toBeInTheDocument();
    expect(document.querySelector('.warehouse-snowfall')).toHaveAttribute('aria-hidden', 'true');
    const wrappers = document.querySelectorAll('.warehouse-choice-wrap');
    expect(wrappers).toHaveLength(2);
    const cards = document.querySelectorAll('article.warehouse-choice');
    expect(cards).toHaveLength(2);
    expect(screen.queryAllByText('AREA OPERASIONAL')).toHaveLength(0);
    expect(screen.queryByText('Gudang Depan')).not.toBeInTheDocument();
    expect(screen.queryByText('Gudang Belakang')).not.toBeInTheDocument();
    expect(screen.queryByText(/Operasional utama|Purchase Order|cold storage|pemantauan stok belakang/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Akses dan data setiap gudang tetap terpisah/i)).not.toBeInTheDocument();
    wrappers.forEach((wrapper) => {
      expect(wrapper.children).toHaveLength(2);
      expect(wrapper.children[0]).toHaveClass('warehouse-choice');
      expect(wrapper.children[0].children).toHaveLength(1);
      expect(wrapper.children[0].children[0]).toHaveClass('warehouse-choice__art');
      expect(wrapper.children[1]).toHaveClass('warehouse-choice__action');
      expect(wrapper.children[1].tagName).toBe('BUTTON');
      expect(wrapper.children[0].querySelector('.warehouse-choice__action')).not.toBeInTheDocument();
      expect(wrapper.querySelector('.warehouse-choice__content')).not.toBeInTheDocument();
    });
  });

  it('provides the two explicitly named native entry buttons and routes to the matching warehouse', () => {
    const onSelect = vi.fn();
    render(<WarehouseSelector onSelect={onSelect} />);
    const front = screen.getByRole('button', { name: 'Masuk Gudang Depan' });
    const back = screen.getByRole('button', { name: 'Masuk Gudang Belakang' });
    expect(front).toHaveAttribute('type', 'button');
    expect(back).toHaveAttribute('type', 'button');
    expect(front.querySelector('svg')).toBeInTheDocument();
    expect(back.querySelector('svg')).toBeInTheDocument();
    fireEvent.click(front);
    expect(onSelect).toHaveBeenNthCalledWith(1, 'front');
    fireEvent.click(back);
    expect(onSelect).toHaveBeenNthCalledWith(2, 'back');
    expect(onSelect).toHaveBeenCalledTimes(2);
  });

  it('keeps both entry buttons keyboard-focusable', () => {
    render(<WarehouseSelector onSelect={() => {}} />);
    const front = screen.getByRole('button', { name: 'Masuk Gudang Depan' });
    const back = screen.getByRole('button', { name: 'Masuk Gudang Belakang' });
    front.focus();
    expect(front).toHaveFocus();
    back.focus();
    expect(back).toHaveFocus();
  });

  it('keeps entry actions at least 48px tall and visually distinguishes the destinations', () => {
    render(<WarehouseSelector onSelect={() => {}} />);
    const front = screen.getByRole('button', { name: 'Masuk Gudang Depan' });
    const back = screen.getByRole('button', { name: 'Masuk Gudang Belakang' });
    expect(front).toHaveClass('warehouse-choice__action');
    expect(back).toHaveClass('warehouse-choice__action');
    // jsdom + vitest css:false does not apply stylesheet rules to getComputedStyle
    // (minHeight comes back empty → NaN). Assert class presence + stylesheet contract instead.
    const css = require('node:fs').readFileSync(
      require('node:path').resolve('src/warehouse/warehouse-selector.css'),
      'utf8',
    );
    const unifiedCss = require('node:fs').readFileSync(
      require('node:path').resolve('src/uiux-unified-3modes-2026.css'),
      'utf8',
    );
    expect(css).toMatch(/\.warehouse-choice__action\s*\{[^}]*min-height\s*:\s*48px/s);
    expect(unifiedCss).toMatch(/\.warehouse-choice__action\s*\{[^}]*min-height\s*:\s*48px\s*!important/s);
    expect(document.querySelector('.warehouse-choice--front')).toBeInTheDocument();
    expect(document.querySelector('.warehouse-choice--back')).toBeInTheDocument();
  });

  it('keeps warehouse cards stacked in one column at every viewport breakpoint', () => {
    const css = require('node:fs').readFileSync(
      require('node:path').resolve('src/warehouse/warehouse-selector.css'),
      'utf8',
    );
    expect(css).toMatch(/\.warehouse-selector__grid\s*\{[^}]*grid-template-columns\s*:\s*minmax\(0,\s*1fr\)/s);
    expect(css).toMatch(/\.warehouse-selector__grid\s*\{[^}]*grid-auto-flow\s*:\s*row/s);
    expect(css).toMatch(/\.warehouse-selector\s*\{[^}]*overflow-x\s*:\s*clip/s);
    expect(css).toMatch(/\.warehouse-selector\s*\{[^}]*overflow-y\s*:\s*visible/s);
    const gridRules = [...css.matchAll(/\.warehouse-selector__grid\s*\{([^}]*)\}/g)].map((match) => match[1]);
    const finalGridRule = gridRules.find((rule) => /grid-template-columns/.test(rule)) || '';
    expect(finalGridRule).toMatch(/grid-template-columns\s*:\s*minmax\(0,\s*1fr\)/);
    expect(css).not.toMatch(/grid-template-columns\s*:\s*repeat\(2/);
    expect(css).not.toMatch(/grid-template-columns\s*:\s*minmax\(100px,\s*36%\)/);
    expect(css).toMatch(/\.warehouse-choice__action\s*\{[^}]*position\s*:\s*static/s);
    expect(css).not.toMatch(/\.warehouse-choice__action\s*\{[^}]*bottom\s*:/s);
  });
});


describe('warehouse snowfall overlay', () => {
  it('keeps the decorative canvas isolated to the warehouse selector and click-through', () => {
    const css = require('node:fs').readFileSync(
      require('node:path').resolve('src/warehouse/warehouse-selector.css'),
      'utf8',
    );
    expect(css).toMatch(/\.warehouse-snowfall\s*\{[^}]*pointer-events\s*:\s*none/s);
    expect(css).toMatch(/\.warehouse-snowfall__canvas\s*\{[^}]*pointer-events\s*:\s*none/s);
    expect(css).toMatch(/prefers-reduced-motion\s*:\s*reduce/);
  });
});
