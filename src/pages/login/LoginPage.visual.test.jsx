import React from 'react';
import { afterEach, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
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
  it('starts the lamp ON at every mount and keeps the login form available', () => {
    const { unmount } = render(<LoginPage />);
    expect(screen.getByTestId('login-robot')).toHaveAttribute('data-lamp-state', 'on');
    expect(screen.getByLabelText('Email operator')).toBeInTheDocument();
    expect(screen.getByLabelText('Password')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Matikan lampu' }));
    expect(screen.getByTestId('login-robot')).toHaveAttribute('data-lamp-state', 'off');
    unmount();

    render(<LoginPage />);
    expect(screen.getByTestId('login-robot')).toHaveAttribute('data-lamp-state', 'on');
  });

  it('preserves the existing Supabase login submit contract', async () => {
    render(<LoginPage />);
    fireEvent.change(screen.getByLabelText('Email operator'), { target: { value: 'operator@example.com' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'secure-password' } });
    fireEvent.click(screen.getByRole('button', { name: /Masuk ke GudangAI/i }));
    await waitFor(() => expect(mocks.login).toHaveBeenCalledWith('operator@example.com', 'secure-password'));
  });

  it('preserves the password reset dialog entry point', () => {
    render(<LoginPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Lupa password?' }));
    expect(screen.getByRole('dialog', { name: 'Atur ulang password' })).toBeInTheDocument();
  });
});
