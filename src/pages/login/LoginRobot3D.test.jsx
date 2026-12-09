import React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import LoginRobot3D from './LoginRobot3D';

describe('LoginRobot3D', () => {
  afterEach(() => cleanup());
  it('keeps an accessible static robot fallback when WebGL is unavailable', async () => {
    render(<LoginRobot3D lampOn />);
    expect(await screen.findByTestId('login-robot-fallback')).toBeInTheDocument();
    expect(screen.getByRole('group', { name: /Rubee 69/i })).toBeInTheDocument();
  });

  it('keeps an animated, voice-state-aware SVG mascot available when WebGL is unavailable', async () => {
    const { rerender } = render(<LoginRobot3D lampOn state="idle" />);
    const fallback = await screen.findByTestId('login-robot-fallback');
    expect(fallback).toHaveAttribute('data-state', 'idle');
    expect(fallback.querySelector('[data-testid="rubee-mouth"]')).toBeInTheDocument();
    expect(fallback.querySelectorAll('[data-testid="rubee-eye"]')).toHaveLength(2);

    rerender(<LoginRobot3D lampOn state="speaking" speechAmplitude={0.5} />);
    const speakingFallback = screen.getByTestId('login-robot-fallback');
    expect(speakingFallback).toHaveAttribute('data-state', 'speaking');
    expect(speakingFallback.style.getPropertyValue('--rubee-mouth-level')).toBe('1.25');
  });

  it('reflects the lamp state on the visual stage', () => {
    const { rerender, container } = render(<LoginRobot3D lampOn />);
    const stage = container.querySelector('.login-robot-stage');
    expect(stage).toHaveAttribute('data-lamp-state', 'on');
    rerender(<LoginRobot3D lampOn={false} />);
    expect(stage).toHaveAttribute('data-lamp-state', 'off');
  });
});
