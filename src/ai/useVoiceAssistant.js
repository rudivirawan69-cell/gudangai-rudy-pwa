import { useCallback, useEffect, useRef, useState } from 'react';
import { sanitizeSpeechText } from './voiceText';

const INITIAL_MESSAGE = '';

export function useVoiceAssistant({ onTranscript } = {}) {
  const [state, setState] = useState('idle');
  const [message, setMessage] = useState(INITIAL_MESSAGE);
  const [autoRead, setAutoReadState] = useState(true);
  const [speechAmplitude, setSpeechAmplitude] = useState(0);
  const recognitionRef = useRef(null);
  const utteranceRef = useRef(null);
  const visualIntervalRef = useRef(null);
  const mountedRef = useRef(true);
  const onTranscriptRef = useRef(onTranscript);
  const stateRef = useRef(state);
  stateRef.current = state;
  onTranscriptRef.current = onTranscript;

  const cancelSpeech = useCallback(() => {
    if (visualIntervalRef.current !== null && typeof window !== 'undefined') {
      window.clearInterval(visualIntervalRef.current);
      visualIntervalRef.current = null;
    }
    utteranceRef.current = null;
    if (mountedRef.current) setSpeechAmplitude(0);
    try {
      if (typeof window !== 'undefined' && window.speechSynthesis) window.speechSynthesis.cancel();
    } catch (_) {}
    if (mountedRef.current) setState((current) => current === 'speaking' ? 'idle' : current);
  }, []);

  const stopListening = useCallback(() => {
    const recognition = recognitionRef.current;
    recognitionRef.current = null;
    try { recognition?.stop?.(); } catch (_) { try { recognition?.abort?.(); } catch (_) {} }
    if (mountedRef.current && stateRef.current === 'listening') setState('idle');
  }, []);

  const stopSpeaking = useCallback(() => {
    cancelSpeech();
    if (mountedRef.current) setAutoReadState(false);
  }, [cancelSpeech]);

  const setAutoRead = useCallback((enabled) => {
    setAutoReadState(Boolean(enabled));
    if (!enabled) cancelSpeech();
  }, [cancelSpeech]);

  const startListening = useCallback(() => {
    if (typeof window === 'undefined') return;
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition || !window.speechSynthesis) {
      setMessage('Perangkat atau browser ini belum mendukung fitur suara. Anda tetap dapat mengetik pertanyaan.');
      setState('idle');
      return;
    }
    stopListening();
    cancelSpeech();
    setMessage('');
    try {
      const recognition = new Recognition();
      recognition.lang = 'id-ID';
      recognition.continuous = false;
      recognition.interimResults = false;
      recognition.onstart = () => { if (mountedRef.current) setState('listening'); };
      recognition.onresult = (event) => {
        if (recognitionRef.current !== recognition) return;
        const transcript = String(event?.results?.[0]?.[0]?.transcript || '').trim();
        if (transcript && mountedRef.current) {
          setState('thinking');
          onTranscriptRef.current?.(transcript);
        }
      };
      recognition.onerror = (event) => {
        if (!mountedRef.current) return;
        setState('idle');
        const denied = ['not-allowed', 'service-not-allowed', 'permission-denied'].includes(event?.error);
        setMessage(denied
          ? 'Izin mikrofon belum diberikan. Aktifkan izin mikrofon pada pengaturan browser atau APK, atau ketik pertanyaan Anda.'
          : 'Suara belum dapat digunakan saat ini. Silakan ketik pertanyaan Anda.');
      };
      recognition.onend = () => {
        if (recognitionRef.current === recognition) recognitionRef.current = null;
        if (mountedRef.current && stateRef.current === 'listening') setState('idle');
      };
      recognitionRef.current = recognition;
      recognition.start();
    } catch (_) {
      setState('idle');
      setMessage('Mikrofon belum dapat diaktifkan. Periksa izin mikrofon atau gunakan kolom teks.');
    }
  }, [cancelSpeech, stopListening]);

  const setThinking = useCallback(() => {
    if (mountedRef.current) setState('thinking');
  }, []);
  const setIdle = useCallback(() => {
    if (mountedRef.current) setState('idle');
  }, []);

  // Silent mode keeps Rubee visibly speaking in sync with the reply's word flow.
  // This is a visual timing cue only; no audio is generated while Auto-baca is OFF.
  const animateReply = useCallback((text) => {
    const content = sanitizeSpeechText(text);
    if (!content || typeof window === 'undefined') return false;
    cancelSpeech();
    const words = content.match(/\\S+/g) || [];
    if (!words.length) return false;
    let index = 0;
    const tick = () => {
      if (!mountedRef.current) return;
      const word = words[index] || '';
      const vowels = (word.toLocaleLowerCase('id-ID').match(/[aiueoáéíóú]/g) || []).length;
      setSpeechAmplitude(Math.min(.9, .16 + vowels * .16));
      index += 1;
      if (index >= words.length) {
        if (visualIntervalRef.current !== null) window.clearInterval(visualIntervalRef.current);
        visualIntervalRef.current = null;
        setSpeechAmplitude(0);
        setState('idle');
      }
    };
    setState('speaking');
    tick();
    if (index < words.length) visualIntervalRef.current = window.setInterval(tick, 260);
    return true;
  }, [cancelSpeech]);

  const speakReply = useCallback((text) => {
    const content = sanitizeSpeechText(text);
    if (!content) return false;
    if (!autoRead) { if (mountedRef.current) setState('idle'); return false; }
    if (typeof window === 'undefined' || !window.speechSynthesis || !window.SpeechSynthesisUtterance) {
      if (mountedRef.current) setState('idle');
      if (mountedRef.current) setSpeechAmplitude(0);
      if (mountedRef.current) setMessage('Browser ini tidak dapat membacakan suara. Jawaban Rubee tetap tersedia dalam bentuk teks.');
      return false;
    }
    try {
      if (visualIntervalRef.current !== null) {
        window.clearInterval(visualIntervalRef.current);
        visualIntervalRef.current = null;
      }
      window.speechSynthesis.cancel();
      const utterance = new window.SpeechSynthesisUtterance(content);
      utteranceRef.current = utterance;
      utterance.lang = 'id-ID';
      utterance.onstart = () => {
        if (mountedRef.current && utteranceRef.current === utterance) {
          setSpeechAmplitude(.22);
          setState('speaking');
        }
      };
      // Web Speech exposes word-boundary events rather than an audio stream.
      // Use the current spoken word's vowel density as a live mouth-opening cue.
      utterance.onboundary = (event) => {
        if (!mountedRef.current || utteranceRef.current !== utterance) return;
        const index = Math.max(0, Number(event?.charIndex) || 0);
        const segment = content.slice(index, index + 8).toLocaleLowerCase('id-ID');
        const vowels = (segment.match(/[aiueoáéíóú]/g) || []).length;
        setSpeechAmplitude(Math.min(.9, .12 + vowels * .13));
      };
      utterance.onend = () => {
        if (mountedRef.current && utteranceRef.current === utterance) {
          utteranceRef.current = null;
          setSpeechAmplitude(0);
          setState('idle');
        }
      };
      utterance.onerror = () => {
        if (mountedRef.current && utteranceRef.current === utterance) {
          utteranceRef.current = null;
          setSpeechAmplitude(0);
          setState('idle');
        }
      };
      setSpeechAmplitude(.22);
      setState('speaking');
      window.speechSynthesis.speak(utterance);
      return true;
    } catch (_) {
      setState('idle');
      setMessage('Suara jawaban tidak dapat diputar pada perangkat ini. Jawaban tetap tersedia dalam bentuk teks.');
      return false;
    }
  }, [autoRead]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      try { recognitionRef.current?.abort?.(); } catch (_) {}
      recognitionRef.current = null;
      if (visualIntervalRef.current !== null && typeof window !== 'undefined') window.clearInterval(visualIntervalRef.current);
      visualIntervalRef.current = null;
      try { if (typeof window !== 'undefined' && window.speechSynthesis) window.speechSynthesis.cancel(); } catch (_) {}
    };
  }, []);

  return {
    state, message, autoRead, speechAmplitude,
    setAutoRead, startListening, stopListening, stopSpeaking,
    speakReply, animateReply, cancelSpeech, setThinking, setIdle,
    supported: typeof window !== 'undefined' && Boolean(window.SpeechRecognition || window.webkitSpeechRecognition) && Boolean(window.speechSynthesis),
  };
}

export default useVoiceAssistant;
