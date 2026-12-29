import { useCallback, useEffect, useRef, useState } from 'react';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstance;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

function joinWithSpace(parts: string[]): string {
  return parts
    .map((p) => p.trim())
    .filter(Boolean)
    .join(' ');
}

interface UseVoiceDictationOptions {
  getText: () => string;
  onTextChange: (nextText: string) => void;
  onError?: (message: string) => void;
}

export function useVoiceDictation({
  getText,
  onTextChange,
  onError,
}: UseVoiceDictationOptions) {
  const isSupported = getSpeechRecognitionCtor() !== null;
  const [isListening, setIsListening] = useState(false);

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const wantsListeningRef = useRef(false);
  const baseTextRef = useRef('');
  const committedRef = useRef('');

  const getTextRef = useRef(getText);
  const onTextChangeRef = useRef(onTextChange);
  const onErrorRef = useRef(onError);
  getTextRef.current = getText;
  onTextChangeRef.current = onTextChange;
  onErrorRef.current = onError;

  const stop = useCallback(() => {
    wantsListeningRef.current = false;
    const rec = recognitionRef.current;
    recognitionRef.current = null;
    if (rec) {
      rec.onend = null;
      try {
        rec.stop();
      } catch {
        // Ignore if already stopped
      }
    }
    setIsListening(false);
  }, []);

  const startSession = useCallback(() => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      onErrorRef.current?.('Live voice input requires Chrome or Edge.');
      return;
    }

    baseTextRef.current = getTextRef.current();
    committedRef.current = '';

    const rec = new Ctor();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = typeof navigator !== 'undefined' && navigator.language ? navigator.language : 'en-US';

    rec.onresult = (event) => {
      let finalSegment = '';
      let interimSegment = '';

      for (let i = 0; i < event.results.length; i += 1) {
        const result = event.results[i];
        const transcript = result[0]?.transcript ?? '';
        if (result.isFinal) {
          finalSegment += ` ${transcript}`;
        } else {
          interimSegment += ` ${transcript}`;
        }
      }

      committedRef.current = finalSegment.trim();
      const combined = joinWithSpace([
        baseTextRef.current,
        committedRef.current,
        interimSegment.trim(),
      ]);
      onTextChangeRef.current(combined);
    };

    rec.onerror = (event) => {
      if (event.error === 'aborted') return;
      if (event.error === 'no-speech' && wantsListeningRef.current) return;

      const msg =
        event.error === 'not-allowed'
          ? 'Microphone permission denied. Allow mic access in browser settings.'
          : event.error === 'network'
            ? 'Live speech service unreachable. Check internet connection in Chrome.'
            : `Voice input error: ${event.error}`;
      onErrorRef.current?.(msg);
      stop();
    };

    rec.onend = () => {
      recognitionRef.current = null;
      if (wantsListeningRef.current) {
        // Seamlessly continue if Chrome ended after a pause
        startSession();
        return;
      }
      setIsListening(false);
    };

    try {
      recognitionRef.current = rec;
      rec.start();
      setIsListening(true);
    } catch {
      recognitionRef.current = null;
      wantsListeningRef.current = false;
      setIsListening(false);
      onErrorRef.current?.('Could not start microphone.');
    }
  }, [stop]);

  const toggle = useCallback(() => {
    if (isListening) {
      stop();
    } else {
      wantsListeningRef.current = true;
      startSession();
    }
  }, [isListening, startSession, stop]);

  useEffect(() => stop, [stop]);

  return { isSupported, isListening, toggle, stop };
}
