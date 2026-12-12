import React from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import LoginLampControl from './LoginLampControl';

beforeAll(() => {
  if (!window.PointerEvent) {
    window.PointerEvent = class PointerEvent extends MouseEvent {
      constructor(type, init = {}) {
        super(type, init);
        Object.defineProperty(this, 'pointerId', { value: init.pointerId ?? 1 });
      }
    };
  }
});
afterEach(cleanup);

describe('LoginLampControl', () => {
  it('keeps lamp helper labels hidden while preserving accessible toggle names', () => {
    const onToggle = vi.fn();
    const { rerender } = render(<LoginLampControl isOn onToggle={onToggle} />);
    const control = screen.getByRole('button', { name: 'Matikan lampu' });
    expect(control).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByText(/TARIK UNTUK|Lampu menyala|Lampu mati/i)).not.toBeInTheDocument();
    fireEvent.click(control);
    expect(onToggle).toHaveBeenCalledTimes(1);

    rerender(<LoginLampControl isOn={false} onToggle={onToggle} />);
    expect(screen.getByRole('button', { name: 'Nyalakan lampu' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('toggles once after a deliberate downward pull of the cord', () => {
    const onToggle = vi.fn();
    render(<LoginLampControl isOn onToggle={onToggle} />);
    const control = screen.getByRole('button', { name: 'Matikan lampu' });
    fireEvent.pointerDown(control, { pointerId: 7, clientY: 100, button: 0 });
    fireEvent.pointerUp(control, { pointerId: 7, clientY: 140, button: 0 });
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it('does not toggle for a short pull or a cancelled gesture', () => {
    const onToggle = vi.fn();
    render(<LoginLampControl isOn onToggle={onToggle} />);
    const control = screen.getByRole('button', { name: 'Matikan lampu' });
    fireEvent.pointerDown(control, { pointerId: 7, clientY: 100, button: 0 });
    fireEvent.pointerUp(control, { pointerId: 7, clientY: 112, button: 0 });
    fireEvent.pointerDown(control, { pointerId: 8, clientY: 100, button: 0 });
    fireEvent.pointerCancel(control, { pointerId: 8, clientY: 150, button: 0 });
    expect(onToggle).not.toHaveBeenCalled();
  });
});
