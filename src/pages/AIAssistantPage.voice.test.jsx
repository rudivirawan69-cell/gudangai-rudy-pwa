import React from 'react';
import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../hooks/useAuth', () => ({
  useAuth: () => ({ accessToken: 'test-token', authStatus: 'authenticated', user: { id: 'operator-test' } }),
}));
vi.mock('swr', () => ({
  default: () => ({ data: [], error: null, isLoading: false, mutate: vi.fn() }),
}));
vi.mock('../components/RubeeVoiceAvatar', () => ({
  default: () => <div data-testid="rubee-avatar" aria-label="Rubee 69" />,
}));

import AIAssistantPage from './AIAssistantPage';

describe('AIAssistantPage Rubee voice controls', () => {
  afterEach(() => vi.restoreAllMocks());

  it('renders the voice avatar, microphone, stop/mute and auto-read controls beside the existing Agent chat', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ success: true, status: 'ok' }),
    }));
    render(<AIAssistantPage />);
    expect(await screen.findByTestId('rubee-avatar')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Mulai bicara ke Rubee' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Stop atau mute suara' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Auto-baca ON/ })).toHaveAttribute('aria-pressed', 'true');
  });
});
