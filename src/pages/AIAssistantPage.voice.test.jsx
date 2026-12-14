import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../data/api', () => ({ callBackendAction: vi.fn(async () => ({ success: true, mode: 'context', sourceReadAt: '2026-12-13T05:00:00.000Z', architecture: {}, stockSummary: { Aman: 0, Waspada: 0, Kritis: 0, topKritis: [] }, topKritis: [], movement7Days: {}, poStatus: {} })) }));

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
  animateReply: vi.fn(() => true),
  autoRead: true,
  state: 'idle',
}));
vi.mock('../ai/useVoiceAssistant', () => ({
  useVoiceAssistant: ({ onTranscript }) => {
    voiceHarness.onTranscript = onTranscript;
    return {
      state: voiceHarness.state,
      message: '',
      autoRead: voiceHarness.autoRead,
      startListening: voiceHarness.startListening,
      stopListening: voiceHarness.stopListening,
      stopSpeaking: voiceHarness.stopSpeaking,
      cancelSpeech: voiceHarness.cancelSpeech,
      setThinking: voiceHarness.setThinking,
      setIdle: voiceHarness.setIdle,
      setAutoRead: voiceHarness.setAutoRead,
      speakReply: voiceHarness.speakReply,
      animateReply: voiceHarness.animateReply,
      speechAmplitude: 0,
    };
  },
}));

import AIAssistantPage from './AIAssistantPage';

describe('AIAssistantPage Rubee voice controls', () => {
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.clearAllMocks(); voiceHarness.state = 'idle'; voiceHarness.autoRead = true; });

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
    const mascotControls = screen.getByRole('group', { name: 'Kontrol maskot Rubee' });
    expect(within(mascotControls).getAllByRole('button')).toHaveLength(4);
    expect(screen.getByRole('button', { name: 'Perkecil kartu Rubee' })).toBeInTheDocument();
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

  it('starts with the full mascot, keeps the composer at the bottom, and auto-compacts after a text reply', async () => {
    let resolveAgentResponse;
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ success: true, status: 'ok' }) })
      .mockImplementationOnce(() => new Promise((resolve) => { resolveAgentResponse = resolve; })));
    render(<AIAssistantPage />);

    const hero = screen.getByTestId('rubee-hero');
    const composer = screen.getByTestId('rubee-composer');
    expect(hero).toHaveAttribute('data-mode', 'full');
    expect(screen.getByTestId('rubee-composer-spacer')).toBeInTheDocument();
    expect(composer).toHaveClass('shrink-0');

    const input = screen.getByRole('textbox', { name: 'Instruksi untuk Rubee' });
    fireEvent.change(input, { target: { value: 'Analisis stok gudang' } });
    fireEvent.click(screen.getByRole('button', { name: 'Kirim ke Rubee' }));
    await waitFor(() => expect(resolveAgentResponse).toBeTypeOf('function'));
    expect(hero).toHaveAttribute('data-mode', 'full');

    await act(async () => {
      resolveAgentResponse({ ok: true, json: async () => ({ success: true, reply: 'Analisis selesai.', model: 'test-model' }) });
    });
    expect(await screen.findByText('Analisis selesai.')).toBeInTheDocument();
    expect(hero).toHaveAttribute('data-mode', 'compact');
    expect(composer).toBeInTheDocument();
    expect(composer.querySelector('textarea')).toBe(input);
  });

  it('manually collapses and expands Rubee without changing the last input source', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ success: true, status: 'ok' }),
    }));
    render(<AIAssistantPage />);
    const hero = screen.getByTestId('rubee-hero');
    expect(hero).toHaveAttribute('data-input-mode', 'voice');
    fireEvent.click(screen.getByRole('button', { name: 'Perkecil kartu Rubee' }));
    expect(hero).toHaveAttribute('data-mode', 'compact');
    expect(hero).toHaveAttribute('data-input-mode', 'voice');
    fireEvent.click(screen.getByRole('button', { name: 'Perbesar kartu Rubee' }));
    expect(hero).toHaveAttribute('data-mode', 'full');
    expect(hero).toHaveAttribute('data-input-mode', 'voice');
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

    fireEvent.click(screen.getByRole('button', { name: 'Buka riwayat chat' }));
    const quickActions = screen.getByTestId('agent-quick-actions');
    expect(quickActions).toHaveClass('grid-cols-2');
    expect(within(quickActions).getAllByRole('button')).toHaveLength(4);
    for (const label of ['Cek Stok Kritis', 'Draf PO Mingguan', 'Validasi & Rekap PO', 'Audit Data Keluar']) {
      expect(within(quickActions).getByRole('button', { name: new RegExp(label) })).toBeInTheDocument();
    }
  });
  it('keeps voice mode full and hides chat history until the operator opens it', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ success: true, status: 'ok' }) }));
    render(<AIAssistantPage />);
    expect(screen.getByTestId('rubee-hero')).toHaveAttribute('data-input-mode', 'voice');
    expect(screen.getByTestId('rubee-hero')).toHaveAttribute('data-mode', 'full');
    expect(screen.queryByRole('log', { name: 'Percakapan dengan Rubee' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Buka riwayat chat' }));
    expect(screen.getByRole('log', { name: 'Percakapan dengan Rubee' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Tutup riwayat chat' }));
    expect(screen.queryByRole('log', { name: 'Percakapan dengan Rubee' })).not.toBeInTheDocument();
  });

  it('auto-compacts after text replies and reads them aloud when the global voice setting is ON', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ success: true, status: 'ok' }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ success: true, reply: 'Jawaban teks saja.', model: 'test-model' }) }));
    render(<AIAssistantPage />);
    const input = await screen.findByRole('textbox', { name: 'Instruksi untuk Rubee' });
    fireEvent.change(input, { target: { value: 'Periksa stok gudang' } });
    fireEvent.click(screen.getByRole('button', { name: 'Kirim ke Rubee' }));
    await waitFor(() => expect(screen.getByTestId('rubee-hero')).toHaveAttribute('data-input-mode', 'text'));
    expect(screen.getByTestId('rubee-hero')).toHaveAttribute('data-mode', 'full');
    expect(await screen.findByText('Jawaban teks saja.')).toBeInTheDocument();
    expect(screen.getByTestId('rubee-hero')).toHaveAttribute('data-mode', 'compact');
    expect(screen.getByRole('log', { name: 'Percakapan dengan Rubee' })).toBeInTheDocument();
    expect(voiceHarness.cancelSpeech).toHaveBeenCalled();
    expect(voiceHarness.speakReply).toHaveBeenCalledWith('Jawaban teks saja.');
    expect(voiceHarness.animateReply).not.toHaveBeenCalled();
  });

  it('switches from text chat to full voice mode and routes voice transcripts to speech output', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ success: true, reply: 'Jawaban suara Rubee.', model: 'test-model' }) }));
    render(<AIAssistantPage />);
    const input = await screen.findByRole('textbox', { name: 'Instruksi untuk Rubee' });
    fireEvent.change(input, { target: { value: 'Tampilkan ringkasan stok' } });
    fireEvent.click(screen.getByRole('button', { name: 'Kirim ke Rubee' }));
    await screen.findByText('Jawaban suara Rubee.');
    expect(screen.getByTestId('rubee-hero')).toHaveAttribute('data-mode', 'compact');
    fireEvent.click(screen.getByRole('button', { name: 'Mulai bicara ke Rubee' }));
    expect(screen.getByTestId('rubee-hero')).toHaveAttribute('data-input-mode', 'voice');
    expect(screen.getByTestId('rubee-hero')).toHaveAttribute('data-mode', 'full');
    expect(voiceHarness.startListening).toHaveBeenCalled();
    await act(async () => { await voiceHarness.onTranscript?.('Cek stok kritis'); });
    await waitFor(() => expect(voiceHarness.speakReply).toHaveBeenCalledWith(expect.stringContaining('Jawaban suara Rubee.')));
    expect(screen.getByTestId('rubee-hero')).toHaveAttribute('data-mode', 'full');
  });

  it('cancels active TTS immediately when the operator submits a text question', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ success: true, status: 'ok' }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ success: true, reply: 'Jawaban teks baru.', model: 'test-model' }) }));
    voiceHarness.state = 'speaking';
    render(<AIAssistantPage />);
    expect(screen.getByTestId('rubee-avatar')).toHaveAttribute('data-state', 'speaking');
    const input = await screen.findByRole('textbox', { name: 'Instruksi untuk Rubee' });
    fireEvent.change(input, { target: { value: 'Ganti ke jawaban teks' } });
    fireEvent.click(screen.getByRole('button', { name: 'Kirim ke Rubee' }));
    await screen.findByText('Jawaban teks baru.');
    expect(voiceHarness.cancelSpeech).toHaveBeenCalled();
    expect(voiceHarness.speakReply).toHaveBeenCalledWith('Jawaban teks baru.');
    expect(screen.getByTestId('rubee-hero')).toHaveAttribute('data-mode', 'compact');
  });


  it('keeps the mascot visibly speaking but leaves audio off when the global voice setting is OFF', async () => {
    voiceHarness.autoRead = false;
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ success: true, status: 'ok' }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ success: true, reply: 'Jawaban yang dibaca manual.', model: 'test-model' }) }));
    render(<AIAssistantPage />);
    const input = await screen.findByRole('textbox', { name: 'Instruksi untuk Rubee' });
    fireEvent.change(input, { target: { value: 'Periksa stok gudang' } });
    fireEvent.click(screen.getByRole('button', { name: 'Kirim ke Rubee' }));
    expect(await screen.findByText('Jawaban yang dibaca manual.')).toBeInTheDocument();
    expect(screen.getByTestId('rubee-hero')).toHaveAttribute('data-mode', 'compact');
    expect(screen.getByRole('button', { name: /Auto-baca OFF/ })).toHaveAttribute('aria-pressed', 'false');
    expect(voiceHarness.animateReply).toHaveBeenCalledWith('Jawaban yang dibaca manual.');
    expect(voiceHarness.speakReply).not.toHaveBeenCalled();
  });

});
