import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import LoginLampControl from './LoginLampControl';

describe('LoginLampControl', () => {
  it('announces the current lamp state accessibly and toggles by tap', () => {
    const onToggle = vi.fn();
    const { rerender } = render(<LoginLampControl isOn onToggle={onToggle} />);
    const control = screen.getByRole('button', { name: 'Matikan lampu' });
    expect(control).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(control);
    expect(onToggle).toHaveBeenCalledTimes(1);

    rerender(<LoginLampControl isOn={false} onToggle={onToggle} />);
    expect(screen.getByRole('button', { name: 'Nyalakan lampu' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('toggles once after a deliberate downward pull of the cord', () => {
    const onToggle = vi.fn();
    render(<LoginLampControl isOn onToggle={onToggle} />);
    const control = screen.getByRole('button', { name: 'Matikan lampu' });
    fireEvent.pointerDown(control, { pointerId: 7, clientY: 100 });
    fireEvent.pointerUp(control, { pointerId: 7, clientY: 140 });
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it('does not toggle for a short pull or a cancelled gesture', () => {
    const onToggle = vi.fn();
    render(<LoginLampControl isOn onToggle={onToggle} />);
    const control = screen.getByRole('button', { name: 'Matikan lampu' });
    fireEvent.pointerDown(control, { pointerId: 7, clientY: 100 });
    fireEvent.pointerUp(control, { pointerId: 7, clientY: 112 });
    fireEvent.pointerDown(control, { pointerId: 8, clientY: 100 });
    fireEvent.pointerCancel(control, { pointerId: 8, clientY: 150 });
    expect(onToggle).not.toHaveBeenCalled();
  });
});
