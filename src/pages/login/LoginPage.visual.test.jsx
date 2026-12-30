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
    // Base stage sizing (mobile-first)
    expect(robotCss).toMatch(/\.login-robot-stage\s*\{[^}]*height:\s*clamp\(218px/);
    expect(robotCss).toMatch(/\.login-robot-stage\s*\{[^}]*min-height:\s*218px/);
    // Narrow mobile override
    expect(robotCss).toMatch(/@media\s*\(\s*max-width:\s*380px\s*\)[\s\S]*?\.login-robot-stage\s*\{[^}]*height:\s*clamp\(202px/);
    // Final desktop/tablet rule must keep the stage inside the reserved frame
    const stageRules = [...robotCss.matchAll(/\.login-robot-stage\s*\{([^}]*)\}/g)].map((match) => match[1]);
    const finalStageRule = stageRules.at(-1) || '';
    expect(finalStageRule).toMatch(/height\s*:\s*min\(\s*28dvh\s*,\s*236px\s*\)/);
    expect(finalStageRule).toMatch(/min-height\s*:\s*0/);
    expect(finalStageRule).toMatch(/max-height\s*:\s*236px/);
  });

  it('preserves the existing Supabase login submit contract', async () => {
    render(<LoginPage />);
    fireEvent.change(screen.getByLabelText('Email operator'), { target: { value: 'operator@example.com' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'secure-password' } });
    fireEvent.click(screen.getByRole('button', { name: /Masuk ke GudangAI/i }));
    await waitFor(() => expect(mocks.login).toHaveBeenCalledWith('operator@example.com', 'secure-password'));
  });

  it('keeps the Soft Clay Supabase login palette aligned with the active theme', () => {
    const css = require('node:fs').readFileSync(
      require('node:path').resolve('src/uiux-theme-authority-2026.css'),
      'utf8',
    );
    const blueTheme = css.split('html[data-theme="soft_light"] {')[1]?.split('\n}')[0] || '';
    expect(blueTheme).toContain('--login-page-bg:');
    expect(blueTheme).toContain('--login-card-bg:');
    expect(blueTheme).toContain('--login-field-bg: #F5F0EA;');
    expect(blueTheme).toContain('--login-field-text: #292B2A;');
    expect(blueTheme).toContain('--login-cta-text: #FFFFFF;');
    expect(css).toContain('html[data-theme="soft_light"] .login-input::placeholder');
    expect(css).toContain('html[data-theme="soft_light"] .login-submit');
  });

  it('preserves the password reset dialog entry point', () => {
    render(<LoginPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Lupa password?' }));
    expect(screen.getByRole('dialog', { name: 'Atur ulang password' })).toBeInTheDocument();
  });

  it('links email, password, and reset modal email inputs with explicit htmlFor and id pairs', () => {
    render(<LoginPage />);
    const emailInput = screen.getByLabelText('Email operator');
    const passwordInput = screen.getByLabelText('Password');
    expect(emailInput).toHaveAttribute('id', 'login-email');
    expect(emailInput.closest('label')).toHaveAttribute('for', 'login-email');
    expect(passwordInput).toHaveAttribute('id', 'login-password');
    expect(passwordInput.closest('label')).toHaveAttribute('for', 'login-password');

    fireEvent.click(screen.getByRole('button', { name: 'Lupa password?' }));
    const resetDialog = screen.getByRole('dialog', { name: 'Atur ulang password' });
    const resetEmailInput = resetDialog.querySelector('input[type="email"]');
    expect(resetEmailInput).toHaveAttribute('id', 'reset-email');
    expect(resetEmailInput?.closest('label')).toHaveAttribute('for', 'reset-email');
  });

  it('disables login inputs, password toggle, and reset button while submitting', async () => {
    let resolveLogin;
    mocks.login.mockImplementationOnce(() => new Promise((resolve) => {
      resolveLogin = resolve;
    }));
    render(<LoginPage />);
    const emailInput = screen.getByLabelText('Email operator');
    const passwordInput = screen.getByLabelText('Password');
    const toggleButton = screen.getByRole('button', { name: 'Tampilkan password' });
    const resetButton = screen.getByRole('button', { name: 'Lupa password?' });

    fireEvent.change(emailInput, { target: { value: 'operator@example.com' } });
    fireEvent.change(passwordInput, { target: { value: 'secure-password' } });
    fireEvent.click(screen.getByRole('button', { name: /Masuk ke GudangAI/i }));

    await waitFor(() => {
      expect(emailInput).toBeDisabled();
      expect(passwordInput).toBeDisabled();
      expect(toggleButton).toBeDisabled();
      expect(resetButton).toBeDisabled();
    });

    resolveLogin();
    await waitFor(() => expect(resetButton).not.toBeDisabled());
  });

  it('updates password toggle aria-label and aria-pressed when clicked', () => {
    render(<LoginPage />);
    const toggleButton = screen.getByRole('button', { name: 'Tampilkan password' });
    expect(toggleButton).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(toggleButton);
    expect(toggleButton).toHaveAttribute('aria-label', 'Sembunyikan password');
    expect(toggleButton).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(toggleButton);
    expect(toggleButton).toHaveAttribute('aria-label', 'Tampilkan password');
    expect(toggleButton).toHaveAttribute('aria-pressed', 'false');
  });

  it('covers password toggle and reset button in login reduced-motion CSS rules', () => {
    const css = require('node:fs').readFileSync(
      require('node:path').resolve('src/pages/login-page.css'),
      'utf8',
    );
    const reducedMotionBlock = css.split(/@media\s*\(\s*prefers-reduced-motion\s*:\s*reduce\s*\)\s*\{/)[1]?.split(/\n\}/)[0] || '';
    expect(reducedMotionBlock).toContain('.login-password-toggle');
    expect(reducedMotionBlock).toContain('.login-reset');
  });
});
