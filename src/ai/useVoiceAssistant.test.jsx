import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useVoiceAssistant } from './useVoiceAssistant';

class MockRecognition {
  start = vi.fn(() => { this.onstart?.(); });
  stop = vi.fn(() => { this.onend?.(); });
  abort = vi.fn(() => { this.onend?.(); });
  onstart = null;
  onend = null;
  onerror = null;
  onresult = null;
  lang = '';
  continuous = false;
  interimResults = false;
}

describe('useVoiceAssistant', () => {
  let recognition;
  let utterances;
  let synthesis;
  beforeEach(() => {
    recognition = null;
    utterances = [];
    synthesis = {
      speak: vi.fn((utterance) => { utterances.push(utterance); }),
      cancel: vi.fn(),
      getVoices: vi.fn(() => [{ name: 'Google Bahasa Indonesia', lang: 'id-ID' }]),
    };
    window.SpeechRecognition = class extends MockRecognition { constructor(){ super(); recognition=this; } };
    window.speechSynthesis = synthesis;
    window.SpeechSynthesisUtterance = class {
      constructor(text){ this.text=text; this.lang=''; this.onstart=null; this.onend=null; this.onerror=null; }
    };
  });
  afterEach(() => {
    vi.useRealTimers();
    delete window.SpeechRecognition;
    delete window.webkitSpeechRecognition;
    delete window.speechSynthesis;
    delete window.SpeechSynthesisUtterance;
  });

  it('transcribes Indonesian speech and returns to idle after recognition ends', () => {
    const onTranscript = vi.fn();
    const { result } = renderHook(() => useVoiceAssistant({ onTranscript }));
    act(() => result.current.startListening());
    expect(result.current.state).toBe('listening');
    expect(recognition.lang).toBe('id-ID');
    act(() => recognition.onresult({ results: [[{ transcript: 'Periksa stok CV' }]] }));
    expect(result.current.state).toBe('thinking');
    expect(onTranscript).toHaveBeenCalledWith('Periksa stok CV');
    act(() => recognition.onend());
    expect(result.current.state).toBe('thinking');
  });

  it('speaks Indonesian replies only when auto-read is enabled and stop cancels speech', () => {
    const { result } = renderHook(() => useVoiceAssistant());
    act(() => result.current.speakReply('Stok aman.'));
    expect(utterances[0].lang).toBe('id-ID');
    expect(synthesis.speak).toHaveBeenCalledTimes(1);
    expect(result.current.state).toBe('speaking');
    act(() => utterances[0].onend());
    expect(result.current.state).toBe('idle');
    act(() => result.current.speakReply('Suara kedua.'));
    act(() => result.current.stopSpeaking());
    expect(synthesis.cancel).toHaveBeenCalled();
    act(() => result.current.setAutoRead(false));
    act(() => result.current.setThinking());
    act(() => result.current.speakReply('Tidak dibacakan.'));
    expect(result.current.state).toBe('idle');
    expect(synthesis.speak).toHaveBeenCalledTimes(2);
  });

  it('updates live mouth amplitude from speech word boundaries and resets after speech', () => {
    const { result } = renderHook(() => useVoiceAssistant());
    act(() => result.current.speakReply('Gudang aman dan siap.'));
    expect(result.current.speechAmplitude).toBe(.22);
    act(() => utterances[0].onboundary({ charIndex: 0, name: 'word' }));
    expect(result.current.speechAmplitude).toBeGreaterThan(.22);
    act(() => utterances[0].onend());
    expect(result.current.speechAmplitude).toBe(0);
  });

  it('shows a friendly fallback when speech APIs are unsupported', () => {
    delete window.SpeechRecognition;
    delete window.speechSynthesis;
    const { result } = renderHook(() => useVoiceAssistant());
    act(() => result.current.startListening());
    expect(result.current.state).toBe('idle');
    expect(result.current.message).toMatch(/belum mendukung|tidak tersedia/i);
  });

  it('cancels speech immediately and aborts recognition when the hook unmounts', () => {
    const { result, unmount } = renderHook(() => useVoiceAssistant());
    act(() => result.current.speakReply('Jawaban lama.'));
    act(() => result.current.cancelSpeech());
    expect(synthesis.cancel).toHaveBeenCalled();
    act(() => result.current.startListening());
    unmount();
    expect(synthesis.cancel).toHaveBeenCalled();
    expect(recognition.abort).toHaveBeenCalled();
  });

  it('returns a friendly message when microphone permission is denied', () => {
    const { result } = renderHook(() => useVoiceAssistant());
    act(() => result.current.startListening());
    act(() => recognition.onerror({ error: 'not-allowed' }));
    expect(result.current.state).toBe('idle');
    expect(result.current.message).toMatch(/izin mikrofon/i);
  });

  it('uses an Indonesian voice and distinct punctuation pauses and pitch for spoken clauses', () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useVoiceAssistant());
    act(() => result.current.speakReply('Stok aman, tetapi PO belum datang. Apakah perlu tindakan?'));

    expect(utterances).toHaveLength(1);
    expect(utterances[0].text).toBe('Stok aman,');
    expect(utterances[0].lang).toBe('id-ID');
    expect(utterances[0].voice.name).toBe('Google Bahasa Indonesia');
    expect(utterances[0].rate).toBe(0.94);
    expect(utterances[0].pitch).toBe(1);

    act(() => utterances[0].onend());
    act(() => vi.advanceTimersByTime(180));
    expect(utterances[1].text).toBe('tetapi pe o belum datang.');
    expect(utterances[1].pitch).toBe(0.98);

    act(() => utterances[1].onend());
    act(() => vi.advanceTimersByTime(340));
    expect(utterances[2].text).toBe('Apakah perlu tindakan?');
    expect(utterances[2].pitch).toBe(1.08);
  });

  it('does not continue queued speech after the operator cancels during a punctuation pause', () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useVoiceAssistant());
    act(() => result.current.speakReply('Stok aman, tetapi PO belum datang.'));
    act(() => utterances[0].onend());
    act(() => result.current.cancelSpeech());
    act(() => vi.advanceTimersByTime(1000));
    expect(utterances).toHaveLength(1);
    expect(result.current.state).toBe('idle');
  });

});
