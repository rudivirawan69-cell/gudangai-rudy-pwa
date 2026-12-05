import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import WarehouseSelector from './WarehouseSelector';

afterEach(() => cleanup());

describe('WarehouseSelector', () => {
  it('renders the brand and warehouse-specific operational labels without redundant intro copy', () => {
    render(<WarehouseSelector onSelect={() => {}} />);
    expect(screen.getByText('GUDANG69_PRODIS')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Pilih area gudang' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Gudang Depan' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Gudang Belakang' })).toBeInTheDocument();
    expect(screen.getByText('AREA OPERASIONAL GUDANG DEPAN')).toBeInTheDocument();
    expect(screen.getByText('AREA OPERASIONAL GUDANG BELAKANG')).toBeInTheDocument();
    expect(screen.queryByText(/database terisolasi/)).not.toBeInTheDocument();
  });

  it('selects only the warehouse whose explicit action is activated', () => {
    const onSelect = vi.fn();
    render(<WarehouseSelector onSelect={onSelect} />);
    fireEvent.click(screen.getAllByRole('button', { name: /Masuk ke area/ })[0]);
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith('front');
    expect(onSelect).not.toHaveBeenCalledWith('back');
  });

  it('keeps both entry actions keyboard-focusable native buttons', () => {
    render(<WarehouseSelector onSelect={() => {}} />);
    const actions = screen.getAllByRole('button', { name: /Masuk ke area/ });
    expect(actions).toHaveLength(2);
    actions[0].focus();
    expect(actions[0]).toHaveFocus();
    actions[1].focus();
    expect(actions[1]).toHaveFocus();
  });
});
