// Turns each family line into speech: Sarvam Bulbul (natural Indian voices), Amazon Polly as backup.
import * as config from './config.js';

const SARVAM_URL = 'https://api.sarvam.ai/text-to-speech';
const SARVAM_MODEL = 'bulbul:v4-flash';
const SARVAM_TIMEOUT_MS = 6000; // see BRAIN_TIMEOUT_MS in config.js for the per-turn budget
const SARVAM_ATTEMPTS = 2;
const LANGUAGE_CODES = { hi: 'hi-IN', mr: 'mr-IN', en: 'en-IN' };

// Mood 0-5 -> [pace, pitch, loudness]. Small even steps so the voice stays recognisably the same person:
// angrier means a little faster, sharper and louder. Temperature stays fixed because changing it changes
// the timbre itself (https://docs.sarvam.ai/api-reference-docs/text-to-speech/convert).
const SARVAM_TEMPERATURE = 0.5;
const STYLES = {
  mummy: [[0.95, 0.0, 1.0], [0.98, 0.02, 1.08], [1.02, 0.04, 1.16], [1.06, 0.07, 1.26], [1.1, 0.1, 1.36], [1.14, 0.13, 1.48]],
  // Papa stays deep and gets firmer and louder rather than shriller.
  papa: [[0.9, -0.12, 1.0], [0.92, -0.11, 1.08], [0.94, -0.1, 1.18], [0.97, -0.08, 1.3], [1.0, -0.06, 1.42], [1.03, -0.04, 1.55]],
  // Friends talk a bit faster and livelier from the start; fake anger is more drama than volume.
  dost: [[1.02, 0.0, 1.05], [1.05, 0.02, 1.1], [1.08, 0.03, 1.18], [1.11, 0.05, 1.26], [1.14, 0.06, 1.34], [1.17, 0.08, 1.42]],
  saheli: [[1.02, 0.02, 1.05], [1.05, 0.04, 1.1], [1.08, 0.06, 1.16], [1.11, 0.08, 1.24], [1.14, 0.1, 1.32], [1.17, 0.12, 1.4]],
};
// Polly neural/generative voices can't change pitch, so anger is only faster and louder there.
const POLLY_PROSODY = [['95%', '+0dB'], ['98%', '+1dB'], ['102%', '+2dB'], ['106%', '+3dB'], ['110%', '+4dB'], ['114%', '+5dB']];

const EMOJI = /[\p{Extended_Pictographic}\u{FE0F}]/gu;
const STAGE_DIRECTIONS = /\([^)]*\)|\[[^\]]*\]|\*[^*]*\*/g;

/** What the voice should actually say: no emojis, stage directions or symbol runs. */
export function speakable(text) {
  return text
    .replace(EMOJI, '')
    .replace(STAGE_DIRECTIONS, ' ')
    .replace(/\.{2,}|…/g, ', ')
    .replace(/!+/g, '.') // some voices read "!" out loud as a word
    .replace(/([?।.])[?।.]+/g, '$1')
    .replace(/\s+/g, ' ')
    .replace(/^[ ,]+|[ ,]+$/g, '');
}

const clampMood = (style, mood) => style[Math.max(0, Math.min(mood, style.length - 1))];

async function sarvam(text, lang, mood, member) {
  const [pace, pitch, loudness] = clampMood(STYLES[member] || STYLES.mummy, mood);
  const body = JSON.stringify({
    text,
    language_code: LANGUAGE_CODES[lang] || 'hi-IN',
    speaker: config.SARVAM_SPEAKERS[member] || config.SARVAM_SPEAKERS.mummy,
    model: SARVAM_MODEL,
    pace,
    pitch,
    loudness,
    temperature: SARVAM_TEMPERATURE,
    output_audio_codec: 'mp3',
  });
  // One quick retry keeps the same voice instead of falling back to a different one mid-conversation.
  for (let attempt = 1; attempt <= SARVAM_ATTEMPTS; attempt++) {
    try {
      const response = await fetch(SARVAM_URL, {
        method: 'POST',
        headers: { 'api-subscription-key': config.SARVAM_API_KEY, 'content-type': 'application/json' },
        body,
        signal: AbortSignal.timeout(SARVAM_TIMEOUT_MS),
      });
      if (!response.ok) throw new Error(`Sarvam ${response.status}: ${(await response.text()).slice(0, 200)}`);
      return (await response.json()).audios.join('');
    } catch (error) {
      console.warn(`Sarvam TTS failed (attempt ${attempt} of ${SARVAM_ATTEMPTS}):`, error.message);
    }
  }
  return null;
}

let pollyClient;

async function polly(text, lang, mood, member) {
  try {
    const { PollyClient, SynthesizeSpeechCommand } = await import('@aws-sdk/client-polly');
    pollyClient ||= new PollyClient({ region: config.AWS_REGION, credentials: await config.awsCredentials() });
    const voice = config.POLLY_VOICES[member] || config.POLLY_VOICES.mummy;
    const [rate, volume] = clampMood(POLLY_PROSODY, mood);
    const pitch = voice.engine === 'standard' && ['papa', 'dost'].includes(member) ? ` pitch="${member === 'papa' ? 'x-low' : 'low'}"` : '';
    const escaped = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const result = await pollyClient.send(
      new SynthesizeSpeechCommand({
        Text: `<speak><prosody rate="${rate}" volume="${volume}"${pitch}>${escaped}</prosody></speak>`,
        TextType: 'ssml',
        VoiceId: voice.voiceId,
        Engine: voice.engine,
        LanguageCode: lang === 'en' ? 'en-IN' : 'hi-IN',
        OutputFormat: 'mp3',
      }),
    );
    return Buffer.from(await result.AudioStream.transformToByteArray()).toString('base64');
  } catch (error) {
    console.warn('Polly failed, the app will use the phone voice:', error.message);
    return null;
  }
}

/** @returns {Promise<{audio: string|null, engine: 'sarvam'|'polly'|'device'}>} */
async function synthesize(text, member, lang, mood) {
  const spoken = speakable(text);
  if (config.VOICE === 'sarvam') {
    const audio = await sarvam(spoken, lang, mood, member);
    if (audio) return { audio, engine: 'sarvam' };
    if (!config.AWS_ENABLED) return { audio: null, engine: 'device' };
  }
  const audio = await polly(spoken, lang, mood, member);
  return { audio, engine: audio ? 'polly' : 'device' };
}

const prefetchKey = (line, lang, mood) => `${line.speaker}|${lang}|${mood}|${line.text.trim()}`;

/**
 * Starts voicing one line right away (used while the model is still writing the rest of the reply).
 * Returns the key under which `attachAudio` will find the finished audio.
 */
export function prefetchAudio(prefetched, line, lang, mood) {
  if (config.VOICE === 'device' || !speakable(line.text)) return;
  const key = prefetchKey(line, lang, mood);
  if (!prefetched.has(key)) prefetched.set(key, synthesize(line.text.trim(), line.speaker, lang, mood));
}

/**
 * Adds base64 MP3 `audio` to each line (all lines in parallel). Lines without audio play on the phone's voice.
 * Audio already started by `prefetchAudio` is reused. `engines` says which voice served each line.
 */
export async function attachAudio(lines, lang, mood, prefetched = new Map()) {
  const speakableLines = lines.filter((line) => speakable(line.text)).map((line) => ({ ...line, text: line.text.trim() }));
  if (config.VOICE === 'device') return { lines: speakableLines, engines: speakableLines.map(() => 'device') };
  let firstReadyAt = null;
  const results = await Promise.all(speakableLines.map((line, index) => {
    const audio = prefetched.get(prefetchKey(line, lang, mood)) ?? synthesize(line.text, line.speaker, lang, mood);
    return index === 0 ? audio.then((result) => ((firstReadyAt = Date.now()), result)) : audio;
  }));
  return {
    lines: speakableLines.map((line, index) => ({ ...line, audio: results[index].audio })),
    engines: results.map((result) => result.engine),
    firstReadyAt,
  };
}
