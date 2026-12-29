import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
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

  it('guards against 3D overlap glitch and rim intensity mismatch', () => {
    const jsxSource = readFileSync(resolve(process.cwd(), 'src/pages/login/LoginRobot3D.jsx'), 'utf8');
    const cssSource = readFileSync(resolve(process.cwd(), 'src/pages/login/login-robot.css'), 'utf8');

    expect(jsxSource).toContain("opacity = '0'");
    expect(jsxSource).toMatch(/rim[\s\S]{0,120}1\.0\s*:\s*0\.55/);
    expect(cssSource).toMatch(/\.login-robot-canvas[\s\S]*?position:\s*absolute/);
    expect(cssSource).toMatch(/\.login-robot-stage__canvas\s*\{[^}]*position:\s*absolute/);
    expect(cssSource).toMatch(/\.login-robot-stage__canvas\s*\{[^}]*height:\s*100%/);
    expect(cssSource).toMatch(/\.login-robot-fallback[\s\S]*?position:\s*absolute/);
  });

  it('keeps a non-collapsing measurable stage on the Supabase login page', () => {
    const css = readFileSync(resolve(process.cwd(), 'src/pages/login/login-robot.css'), 'utf8');
    expect(css).toMatch(/\.login-robot-stage\s*\{[^}]*height:\s*clamp\(218px/);
    expect(css).toMatch(/\.login-robot-stage\s*\{[^}]*min-height:\s*218px/);
    expect(css).not.toMatch(/\.login-robot-stage\s*\{[^}]*height:\s*100%[^}]*min-height:\s*0/);
  });

});