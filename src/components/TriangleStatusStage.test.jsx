import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { TriangleStatusStage } from './TriangleStatusStage';

const cards = {
  opsCard: { title: 'Sistem Operasional', badge: 'Koneksi online', icon: <span>O</span> },
  divisiCard: { title: 'Status per Divisi', badge: '120 SKU', icon: <span>D</span> },
  poCard: { title: 'Status PO', badge: '3 aktif', icon: <span>P</span> },
};

function renderStage(onCardClick = vi.fn()) {
  render(<TriangleStatusStage {...cards} onCardClick={onCardClick} />);
  return onCardClick;
}

describe('TriangleStatusStage interactions', () => {
  beforeEach(() => {
    // jsdom versions without native PointerEvent otherwise drop pointerId,
    // causing drag tests to exercise the click path instead of pointer tracking.
    if (typeof window.PointerEvent === 'undefined') {
      class TestPointerEvent extends MouseEvent {
        constructor(type, init = {}) {
          super(type, init);
          Object.defineProperty(this, 'pointerId', { value: init.pointerId ?? 1 });
          Object.defineProperty(this, 'pointerType', { value: init.pointerType ?? 'mouse' });
          Object.defineProperty(this, 'isPrimary', { value: init.isPrimary ?? true });
        }
      }
      vi.stubGlobal('PointerEvent', TestPointerEvent);
      window.PointerEvent = TestPointerEvent;
    }
    vi.stubGlobal('ResizeObserver', class {
      observe() {}
      disconnect() {}
    });
    window.localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('opens the matching detail from a normal pointer tap', () => {
    const onCardClick = renderStage();
    const card = screen.getByRole('button', { name: /Sistem Operasional/ });

    fireEvent.pointerDown(card, { pointerId: 1, button: 0, clientX: 80, clientY: 80 });
    fireEvent.pointerUp(card, { pointerId: 1, clientX: 80, clientY: 80 });
    fireEvent.click(card);

    expect(onCardClick).toHaveBeenCalledTimes(1);
    expect(onCardClick).toHaveBeenCalledWith('ops');
  });

  it('does not open a detail after a drag gesture', () => {
    const onCardClick = renderStage();
    const card = screen.getByRole('button', { name: /Status PO/ });

    fireEvent.pointerDown(card, { pointerId: 2, button: 0, clientX: 80, clientY: 80 });
    fireEvent.pointerMove(card, { pointerId: 2, clientX: 100, clientY: 80 });
    fireEvent.pointerUp(card, { pointerId: 2, clientX: 100, clientY: 80 });
    fireEvent.click(card, { detail: 1 });
    expect(onCardClick).not.toHaveBeenCalled();

    // A browser may omit the post-drag click; keyboard activation must still work.
    fireEvent.click(card, { detail: 0 });
    expect(onCardClick).toHaveBeenCalledTimes(1);
    expect(onCardClick).toHaveBeenCalledWith('po');
  });

  it('keeps keyboard/native button activation available', () => {
    const onCardClick = renderStage();
    fireEvent.click(screen.getByRole('button', { name: /Status per Divisi/ }));

    expect(onCardClick).toHaveBeenCalledTimes(1);
    expect(onCardClick).toHaveBeenCalledWith('divisi');
  });
});
