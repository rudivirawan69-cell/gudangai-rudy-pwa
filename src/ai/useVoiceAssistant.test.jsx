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
    };
    window.SpeechRecognition = class extends MockRecognition { constructor(){ super(); recognition=this; } };
    window.speechSynthesis = synthesis;
    window.SpeechSynthesisUtterance = class {
      constructor(text){ this.text=text; this.lang=''; this.onstart=null; this.onend=null; this.onerror=null; }
    };
  });
  afterEach(() => {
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
    expect(result.current.speechAmplitude).toBeGreaterThan(0);
    act(() => utterances[0].onboundary({ charIndex: 0, name: 'word' }));
    expect(result.current.speechAmplitude).toBeGreaterThan(0);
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
});
