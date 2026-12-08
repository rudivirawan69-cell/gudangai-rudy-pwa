import React from 'react';
import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import RubeeVoiceAvatar from './RubeeVoiceAvatar';
import RubeeMiniFab from './RubeeMiniFab';

describe('Rubee voice visual components', () => {
  afterEach(() => vi.restoreAllMocks());
  it('renders an accessible static avatar when reduced motion is preferred', () => {
    Object.defineProperty(window, 'matchMedia', { configurable: true, value: vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() })) });
    render(<RubeeVoiceAvatar state="speaking" />);
    expect(screen.getByRole('img', { name: 'Ilustrasi robot Rubee 69' })).toBeInTheDocument();
  });
  it('renders a labelled SVG mini FAB with a button target', () => {
    const onClick = vi.fn();
    render(<RubeeMiniFab onClick={onClick} />);
    const button = screen.getByRole('button', { name: 'Buka Rubee Voice AI' });
    expect(button).toHaveClass('rubee-mini-fab');
    button.click();
    expect(onClick).toHaveBeenCalledOnce();
  });
});
