import React from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import WarehouseSelector from './WarehouseSelector';

afterEach(() => cleanup());

describe('WarehouseSelector', () => {
  it('keeps the brand and renders only a scene plus one action in each warehouse card', () => {
    render(<WarehouseSelector onSelect={() => {}} />);
    expect(screen.getByText('GUDANG69_PRODIS')).toBeInTheDocument();
    expect(screen.queryByText(/AREA OPERASIONAL/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/database terisolasi/i)).not.toBeInTheDocument();
    expect(screen.queryByText('Gudang Depan')).not.toBeInTheDocument();
    expect(screen.queryByText('Gudang Belakang')).not.toBeInTheDocument();
    const cards = document.querySelectorAll('article.warehouse-choice');
    expect(cards).toHaveLength(2);
    cards.forEach((card) => {
      expect(card.children).toHaveLength(2);
      expect(card.children[0]).toHaveClass('warehouse-choice__art');
      expect(card.children[1]).toHaveClass('warehouse-choice__action');
      expect(card.children[1].tagName).toBe('BUTTON');
      expect(within(card).queryByText(/AREA OPERASIONAL|3D\s*[•·]|database terisolasi/i)).not.toBeInTheDocument();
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
    expect(css).toMatch(/\.warehouse-choice__action\s*\{[^}]*min-height\s*:\s*48px/s);
    expect(css).toMatch(/min-height\s*:\s*48px\s*!important/);
    expect(document.querySelector('.warehouse-choice--front')).toBeInTheDocument();
    expect(document.querySelector('.warehouse-choice--back')).toBeInTheDocument();
  });

});
