import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import LoginPage from '../LoginPage';

const mocks = vi.hoisted(() => ({ login: vi.fn(), resetPasswordForEmail: vi.fn() }));
vi.mock('../../hooks/useAuth', () => ({ useAuth: () => ({ login: mocks.login }) }));
vi.mock('../../data/supabaseAuth', () => ({
  isSupabaseConfigured: () => true,
  getSupabaseClient: () => ({ auth: { resetPasswordForEmail: mocks.resetPasswordForEmail } }),
}));
vi.mock('./LoginRobot3D', () => ({
  default: ({ lampOn }) => <div data-testid="login-robot" data-lamp-state={lampOn ? 'on' : 'off'} />,
}));
vi.mock('./LoginLampControl', () => ({
  default: ({ isOn, onToggle }) => (
    <button type="button" aria-label={isOn ? 'Matikan lampu' : 'Nyalakan lampu'} aria-pressed={isOn} onClick={onToggle}>
      Lampu
    </button>
  ),
}));

beforeEach(() => { vi.clearAllMocks(); });
afterEach(cleanup);

describe('LoginPage Rubee visual integration', () => {
  it('starts the lamp ON at every mount and keeps the login form available', async () => {
    const { unmount } = render(<LoginPage />);
    expect(await screen.findByTestId('login-robot')).toHaveAttribute('data-lamp-state', 'on');
    expect(screen.getByLabelText('Email operator')).toBeInTheDocument();
    expect(screen.getByLabelText('Password')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Matikan lampu' }));
    expect(screen.getByTestId('login-robot')).toHaveAttribute('data-lamp-state', 'off');
    unmount();

    render(<LoginPage />);
    expect(await screen.findByTestId('login-robot')).toHaveAttribute('data-lamp-state', 'on');
  });

  it('keeps the mascot stage inside its responsive visual frame after lazy loading', async () => {
    render(<LoginPage />);
    expect(document.querySelector('.login-visual')).toBeInTheDocument();
    expect(await screen.findByTestId('login-robot')).toBeInTheDocument();
    const robotCss = require('node:fs').readFileSync(
      require('node:path').resolve('src/pages/login/login-robot.css'),
      'utf8',
    );
    const unifiedCss = require('node:fs').readFileSync(
      require('node:path').resolve('src/uiux-unified-3modes-2026.css'),
      'utf8',
    );
    expect(unifiedCss).toContain('html[data-theme] .login-visual');
    expect(unifiedCss).toContain('background:transparent!important;');
    expect(unifiedCss).toContain('border:0!important;');
    expect(unifiedCss).toContain('box-shadow:none!important;');
    expect(unifiedCss).toContain('--accent:#d6a64c;');
    const stageRules = [...robotCss.matchAll(/\.login-robot-stage\s*\{([^}]*)\}/g)].map((match) => match[1]);
    const finalStageRule = stageRules.at(-1) || '';
    expect(finalStageRule).toMatch(/height\s*:\s*100%/);
    expect(finalStageRule).toMatch(/min-height\s*:\s*0/);
    expect(finalStageRule).not.toMatch(/min-height\s*:\s*218px/);
  });

  it('preserves the existing Supabase login submit contract', async () => {
    render(<LoginPage />);
    fireEvent.change(screen.getByLabelText('Email operator'), { target: { value: 'operator@example.com' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'secure-password' } });
    fireEvent.click(screen.getByRole('button', { name: /Masuk ke GudangAI/i }));
    await waitFor(() => expect(mocks.login).toHaveBeenCalledWith('operator@example.com', 'secure-password'));
  });

  it('keeps the Blue Pro Glass Supabase login palette aligned with the active theme', () => {
    const css = require('node:fs').readFileSync(
      require('node:path').resolve('src/uiux-theme-authority-2026.css'),
      'utf8',
    );
    const blueTheme = css.split('html[data-theme="soft_light"] {')[1]?.split('\n}')[0] || '';
    expect(blueTheme).toContain('--login-page-bg:');
    expect(blueTheme).toContain('--login-card-bg:');
    expect(blueTheme).toContain('--login-field-bg: #F7FAFF;');
    expect(blueTheme).toContain('--login-field-text: #142A45;');
    expect(blueTheme).toContain('--login-cta-text: #FFFFFF;');
    expect(css).toContain('html[data-theme="soft_light"] .login-input::placeholder');
    expect(css).toContain('html[data-theme="soft_light"] .login-submit');
  });

  it('preserves the password reset dialog entry point', () => {
    render(<LoginPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Lupa password?' }));
    expect(screen.getByRole('dialog', { name: 'Atur ulang password' })).toBeInTheDocument();
  });
});
