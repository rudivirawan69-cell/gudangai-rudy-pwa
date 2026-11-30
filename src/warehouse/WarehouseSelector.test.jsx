import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import WarehouseSelector from './WarehouseSelector';

afterEach(() => cleanup());

describe('WarehouseSelector', () => {
  it('shows two distinct accessible warehouse choices', () => {
    render(<WarehouseSelector onSelect={() => {}} />);
    expect(screen.getByRole('heading', { name: 'Pilih area gudang' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Masuk ke Gudang Depan' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Masuk ke Gudang Belakang' })).toBeInTheDocument();
    expect(screen.getByText('Akses dan data setiap gudang tetap terpisah.')).toBeInTheDocument();
  });

  it('selects only the warehouse card the operator activates', () => {
    const onSelect = vi.fn();
    render(<WarehouseSelector onSelect={onSelect} />);
    fireEvent.click(screen.getByRole('button', { name: 'Masuk ke Gudang Depan' }));
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith('front');
    expect(onSelect).not.toHaveBeenCalledWith('back');
  });

  it('keeps both warehouse cards keyboard-focusable native buttons', () => {
    render(<WarehouseSelector onSelect={() => {}} />);
    const front = screen.getByRole('button', { name: 'Masuk ke Gudang Depan' });
    const back = screen.getByRole('button', { name: 'Masuk ke Gudang Belakang' });
    front.focus();
    expect(front).toHaveFocus();
    back.focus();
    expect(back).toHaveFocus();
    expect(front.tagName).toBe('BUTTON');
    expect(back.tagName).toBe('BUTTON');
  });
});
