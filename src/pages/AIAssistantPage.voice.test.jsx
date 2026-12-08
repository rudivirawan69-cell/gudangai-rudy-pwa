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

  it('renders voice, camera, attachment, sharing, and reminder controls beside the Agent chat', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ success: true, status: 'ok' }),
    }));
    render(<AIAssistantPage />);
    expect(await screen.findByTestId('rubee-avatar')).toBeInTheDocument();
    const assistantRegion = screen.getByRole('region', { name: 'Agent Rubee Intelligence' });
    expect(assistantRegion).toHaveStyle({ minHeight: '20rem' });
    expect(screen.getByRole('heading', { name: 'Agent Rubee Intelligence' })).toBeInTheDocument();
    expect(screen.getByText('Apa yang perlu dibantu?')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Mulai bicara ke Rubee' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Stop atau mute suara' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Auto-baca ON/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Ambil foto dokumen atau barang' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Lampirkan foto atau PDF' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Bagikan ringkasan Rubee' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Reminder aktif/ })).toBeInTheDocument();
    expect(screen.getByLabelText('Ambil foto dengan kamera')).toHaveAttribute('capture', 'environment');
    expect(screen.getByLabelText('Pilih foto atau PDF')).toHaveAttribute('accept', 'image/*,application/pdf');
  });
});
