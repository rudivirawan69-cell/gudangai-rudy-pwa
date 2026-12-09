import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../hooks/useAuth', () => ({
  useAuth: () => ({ accessToken: 'test-token', authStatus: 'authenticated', user: { id: 'operator-test' } }),
}));
vi.mock('swr', () => ({
  default: () => ({ data: [], error: null, isLoading: false, mutate: vi.fn() }),
}));
vi.mock('../components/RubeeVoiceAvatar', () => ({
  default: ({ state, speechAmplitude }) => <div data-testid="rubee-avatar" data-state={state} data-speech-amplitude={speechAmplitude} aria-label="Rubee 69" />,
}));
const voiceHarness = vi.hoisted(() => ({
  onTranscript: null,
  startListening: vi.fn(),
  stopListening: vi.fn(),
  stopSpeaking: vi.fn(),
  cancelSpeech: vi.fn(),
  setThinking: vi.fn(),
  setIdle: vi.fn(),
  setAutoRead: vi.fn(),
  speakReply: vi.fn(() => true),
  state: 'idle',
}));
vi.mock('../ai/useVoiceAssistant', () => ({
  useVoiceAssistant: ({ onTranscript }) => {
    voiceHarness.onTranscript = onTranscript;
    return {
      state: voiceHarness.state,
      message: '',
      autoRead: true,
      startListening: voiceHarness.startListening,
      stopListening: voiceHarness.stopListening,
      stopSpeaking: voiceHarness.stopSpeaking,
      cancelSpeech: voiceHarness.cancelSpeech,
      setThinking: voiceHarness.setThinking,
      setIdle: voiceHarness.setIdle,
      setAutoRead: voiceHarness.setAutoRead,
      speakReply: voiceHarness.speakReply,
      speechAmplitude: 0,
    };
  },
}));

import AIAssistantPage from './AIAssistantPage';

describe('AIAssistantPage Rubee voice controls', () => {
  afterEach(() => { cleanup(); vi.restoreAllMocks(); voiceHarness.state = 'idle'; });

  it('renders voice, camera, attachment, sharing, and reminder controls beside the Agent chat', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ success: true, status: 'ok' }),
    }));
    render(<AIAssistantPage />);
    expect(await screen.findByTestId('rubee-avatar')).toBeInTheDocument();
    expect(screen.getByTestId('rubee-hero')).toHaveAttribute('data-mode', 'full');
    const assistantRegion = screen.getByRole('region', { name: 'Agent Rubee Intelligence' });
    expect(assistantRegion).toHaveStyle({ minHeight: 0 });
    expect(screen.getByRole('heading', { name: 'Agent Rubee Intelligence' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ke beranda' })).toBeInTheDocument();
    expect(screen.getByText('Apa yang perlu dibantu?')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Mulai bicara ke Rubee' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Stop atau mute suara' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Auto-baca ON/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Ambil foto dokumen atau barang' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Lampirkan foto atau PDF' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Bagikan ringkasan Rubee' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Instruksi untuk Rubee' }).tagName).toBe('TEXTAREA');
    expect(screen.getByRole('group', { name: 'Kontrol pesan' })).toBeInTheDocument();
    fireEvent.focus(screen.getByRole('textbox', { name: 'Instruksi untuk Rubee' }));
    expect(screen.getByTestId('rubee-hero')).toHaveAttribute('data-mode', 'full');
    expect(screen.queryByRole('button', { name: 'MENU' })).not.toBeInTheDocument();
    fireEvent.blur(screen.getByRole('textbox', { name: 'Instruksi untuk Rubee' }));
    fireEvent.click(screen.getByRole('button', { name: 'Mulai bicara ke Rubee' }));
    expect(voiceHarness.startListening).toHaveBeenCalled();
    expect(screen.getByTestId('rubee-hero')).toHaveAttribute('data-mode', 'full');
    expect(screen.getByRole('button', { name: /Reminder aktif/ })).toBeInTheDocument();
    expect(screen.getByLabelText('Ambil foto dengan kamera')).toHaveAttribute('capture', 'environment');
    expect(screen.getByLabelText('Pilih foto atau PDF')).toHaveAttribute('accept', 'image/*,application/pdf');
  });

  it('keeps long conversations compact and the transcript independently scrollable', async () => {
    const longReply = Array.from({ length: 50 }, (_, index) => `Baris jawaban ${index + 1}: detail analisis operasional Rubee.`).join('\\n');
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ success: true, status: 'ok' }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ success: true, reply: longReply, model: 'test-model' }) }));
    render(<AIAssistantPage />);
    const messageBox = await screen.findByLabelText('Instruksi untuk Rubee');
    fireEvent.change(messageBox, { target: { value: 'Analisis kondisi gudang' } });
    fireEvent.click(screen.getByRole('button', { name: 'Kirim ke Rubee' }));

    await waitFor(() => expect(screen.getByTestId('rubee-hero')).toHaveAttribute('data-mode', 'compact'));
    expect(await screen.findByText(/Baris jawaban 50/)).toBeInTheDocument();
    expect(screen.getByRole('log')).toHaveClass('overflow-y-auto');
    expect(screen.getByTestId('rubee-composer').querySelector('textarea')).toBe(messageBox);
  });

  it('keeps the full mascot centered and presents four complete quick actions in a 2x2 grid', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ success: true, status: 'ok' }),
    }));
    render(<AIAssistantPage />);

    const hero = screen.getByTestId('rubee-hero');
    expect(hero).toHaveAttribute('data-mode', 'full');
    expect(within(hero).queryByText(/Rubee 69 · Selamat/)).not.toBeInTheDocument();
    expect(within(hero).getByTestId('rubee-avatar').parentElement).toHaveClass('ai-rubee-hero__avatar');
    expect(within(hero).getByRole('group', { name: 'Kontrol maskot Rubee' })).toHaveClass('grid-cols-2');

    const quickActions = screen.getByTestId('agent-quick-actions');
    expect(quickActions).toHaveClass('grid-cols-2');
    expect(within(quickActions).getAllByRole('button')).toHaveLength(4);
    for (const label of ['Cek Stok Kritis', 'Draf PO Mingguan', 'Validasi & Rekap PO', 'Audit Data Keluar']) {
      expect(within(quickActions).getByRole('button', { name: new RegExp(label) })).toBeInTheDocument();
    }
  });
});
