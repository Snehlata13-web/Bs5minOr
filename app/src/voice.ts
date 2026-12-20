import { createAudioPlayer } from 'expo-audio';
import { File, Paths } from 'expo-file-system';
import * as Speech from 'expo-speech';
import { Platform } from 'react-native';
import { Line } from './api';
import { member } from './family';

const EMOJI = /[\p{Extended_Pictographic}\u200d\ufe0f]/gu;
const STAGE_DIRECTIONS = /\([^)]*\)|\[[^\]]*\]|\*[^*]*\*/g;

/** Same clean-up as the backend: some voices read "!" and emojis out loud. */
const speakable = (text: string) =>
  text
    .replace(EMOJI, '')
    .replace(STAGE_DIRECTIONS, ' ')
    .replace(/\.{2,}|…/g, ', ')
    .replace(/!+/g, '.')
    .replace(/([?।.])[?।.]+/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
const LANGUAGE_TAGS = { hi: 'hi-IN', mr: 'mr-IN', en: 'en-IN' } as const;

let stopCurrent: (() => void) | null = null;
let cancelled = false;

async function audioSource(base64: string): Promise<string> {
  if (Platform.OS === 'web') return `data:audio/mpeg;base64,${base64}`;
  const file = new File(Paths.cache, `bs5-${Date.now()}-${Math.random().toString(36).slice(2)}.mp3`);
  await file.write(base64, { encoding: 'base64' });
  return file.uri;
}

async function playPollyAudio(base64: string): Promise<void> {
  const player = createAudioPlayer(await audioSource(base64));
  return new Promise((resolve) => {
    const subscription = player.addListener('playbackStatusUpdate', (status) => {
      if (status.didJustFinish) finish();
    });
    function finish() {
      subscription.remove();
      player.remove();
      stopCurrent = null;
      resolve();
    }
    stopCurrent = finish;
    player.play();
  });
}

const MS_PER_CHARACTER = 110;
const SPEECH_GRACE_MS = 2500;

function speakOnDevice(text: string, speaker: string, lang: keyof typeof LANGUAGE_TAGS): Promise<void> {
  const { pitch, rate } = member(speaker).deviceVoice;
  return new Promise((resolve) => {
    // Some engines never fire onDone (e.g. web without voices); never let the conversation hang on it.
    const safety = setTimeout(done, text.length * MS_PER_CHARACTER + SPEECH_GRACE_MS);
    function done() {
      clearTimeout(safety);
      resolve();
    }
    stopCurrent = () => Speech.stop();
    Speech.speak(speakable(text), {
      language: LANGUAGE_TAGS[lang] ?? 'hi-IN',
      pitch,
      rate,
      onDone: done,
      onStopped: done,
      onError: done,
    });
  });
}

export async function speakLines(
  lines: Line[],
  lang: keyof typeof LANGUAGE_TAGS,
  onLineStart: (line: Line) => void,
): Promise<void> {
  cancelled = false;
  for (const line of lines) {
    if (cancelled) return;
    onLineStart(line);
    if (line.audio) {
      await playPollyAudio(line.audio).catch(() => speakOnDevice(line.text, line.speaker, lang));
    } else {
      await speakOnDevice(line.text, line.speaker, lang);
    }
  }
}


export function stopSpeaking() {
  cancelled = true;
  stopCurrent?.();
  Speech.stop();
}
