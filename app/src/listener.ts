import { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent } from 'expo-speech-recognition';
import { useCallback, useEffect, useRef, useState } from 'react';

// A session that ends this fast without any speech means the mic never really listened.
const MIN_REAL_LISTEN_MS = 1500;
// If the kid hasn't started talking by then, the parent carries on.
const SILENCE_TIMEOUT_MS = 6000;
// Once the kid is talking, wait for a real pause before replying, so a whole sentence gets heard.
const END_OF_SPEECH_PAUSE_MS = 1500;

/**
 * Listens to the kid's full answer (several sentences with short pauses are fine).
 * `onHeard('')` means the kid stayed silent; `onHeard(null)` means the microphone is unusable.
 */
export function useListener(onHeard: (text: string | null) => void) {
  const [listening, setListening] = useState(false);
  const [partial, setPartial] = useState('');
  const delivered = useRef(true);
  const startedAt = useRef(0);
  const heardText = useRef({ final: '', interim: '' });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onHeardRef = useRef(onHeard);
  useEffect(() => {
    onHeardRef.current = onHeard;
  }, [onHeard]);

  const clearTimer = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  }, []);

  const spokenSoFar = () => `${heardText.current.final} ${heardText.current.interim}`.trim();

  const deliver = useCallback(
    (text: string | null) => {
      clearTimer();
      if (delivered.current) return;
      delivered.current = true;
      onHeardRef.current(text);
    },
    [clearTimer],
  );

  const finish = useCallback(() => {
    deliver(spokenSoFar());
    ExpoSpeechRecognitionModule.stop();
  }, [deliver]);

  useSpeechRecognitionEvent('start', () => setListening(true));
  useSpeechRecognitionEvent('end', () => {
    setListening(false);
    const text = spokenSoFar();
    if (text) deliver(text);
    else deliver(Date.now() - startedAt.current < MIN_REAL_LISTEN_MS ? null : '');
  });
  useSpeechRecognitionEvent('error', (event) => {
    if (event.error !== 'no-speech' && event.error !== 'speech-timeout' && event.error !== 'aborted') deliver(null);
  });
  useSpeechRecognitionEvent('result', (event) => {
    const transcript = event.results[0]?.transcript ?? '';
    if (event.isFinal) {
      heardText.current = { final: `${heardText.current.final} ${transcript}`.trim(), interim: '' };
    } else {
      heardText.current.interim = transcript;
    }
    setPartial(spokenSoFar());
    clearTimer();
    timer.current = setTimeout(finish, END_OF_SPEECH_PAUSE_MS);
  });

  const listen = useCallback(
    async (lang: string): Promise<boolean> => {
      const permission = await ExpoSpeechRecognitionModule.requestPermissionsAsync().catch(() => null);
      if (!permission?.granted) return false;
      delivered.current = false;
      startedAt.current = Date.now();
      heardText.current = { final: '', interim: '' };
      setPartial('');
      ExpoSpeechRecognitionModule.start({ lang, interimResults: true, continuous: true });
      clearTimer();
      timer.current = setTimeout(() => {
        deliver('');
        ExpoSpeechRecognitionModule.abort();
      }, SILENCE_TIMEOUT_MS);
      return true;
    },
    [clearTimer, deliver],
  );

  // Ask for the mic while the alarm is still ringing, so the first reply is not blocked by a permission prompt.
  const prepare = useCallback(() => {
    ExpoSpeechRecognitionModule.requestPermissionsAsync().catch(() => null);
  }, []);

  const cancel = useCallback(() => {
    clearTimer();
    delivered.current = true;
    ExpoSpeechRecognitionModule.abort();
  }, [clearTimer]);

  useEffect(() => clearTimer, [clearTimer]);

  return { listening, partial, listen, cancel, prepare };
}
