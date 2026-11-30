import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import WarehouseSelector from './WarehouseSelector';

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

  it('supports keyboard activation through native buttons', () => {
    const onSelect = vi.fn();
    render(<WarehouseSelector onSelect={onSelect} />);
    screen.getByRole('button', { name: 'Masuk ke Gudang Belakang' }).focus();
    fireEvent.keyDown(screen.getByRole('button', { name: 'Masuk ke Gudang Belakang' }), { key: 'Enter' });
    expect(onSelect).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Masuk ke Gudang Belakang' }));
    expect(onSelect).toHaveBeenCalledWith('back');
  });
});
