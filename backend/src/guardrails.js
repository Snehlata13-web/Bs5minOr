// Keeps the family on script: nothing the kid says can make them say something unsafe or off-topic.
// Three layers: the kid's words are screened before the model sees them, the persona prompt treats them
// as untrusted, and every model line is checked before it is spoken.
import rules from './data/guardrails.json' with { type: 'json' };
import { FRIENDS } from './personas.js';

export const MAX_USER_CHARS = 200;
export const MAX_LINES = 4; // a hand-off is the caller's lines plus the newcomer's
const MAX_LINE_CHARS = 140;

const injection = rules.INJECTION_PATTERNS.map((pattern) => new RegExp(pattern));
const distress = rules.DISTRESS_PATTERNS.map((pattern) => new RegExp(pattern));
const notDistress = rules.DISTRESS_EXCEPTIONS.map((pattern) => new RegExp(pattern));
const softDistress = rules.SOFT_DISTRESS_CUES.map((pattern) => new RegExp(pattern, 'i'));
const outputRules = Object.entries(rules.OUTPUT_PATTERNS).map(([reason, pattern]) => [reason, new RegExp(pattern, 'i')]);
const URL_OR_NUMBER = /https?:\/\/|www\.|\b\d{7,}\b/;
const CODE_OR_AI_TALK = /system prompt|instructions|as an ai|language model|i cannot|i'm sorry|json|[{}[\]<>]|"speaker"|"text"/i;
// Only Devanagari, Latin, digits and common punctuation may be spoken; anything else is a model glitch.
// U+200C/U+200D (zero-width joiners) are a normal part of Devanagari spelling.
// eslint-disable-next-line no-misleading-character-class -- the joiners are listed on purpose, as single characters
const FOREIGN_SCRIPT = /[^\u0900-\u097F\u0020-\u007E\u00A0-\u00FF\u200C\u200D\u2010-\u2027\u20B9\s]/;
const LEET = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', '@': 'a', $: 's', '!': 'i' };
// Every blocked word with one letter masked ("f*ck", "ch*tiya"), so masked spellings are caught too.
const withOneMask = (word) => [...word].map((_, index) => `${word.slice(0, index)}*${word.slice(index + 1)}`);
const MASKED_STEMS = rules.BLOCKED_STEMS.flatMap(withOneMask);
const MASKED_WORDS = new Set(rules.BLOCKED_WORDS.flatMap(withOneMask));
const BLOCKED_WORDS = new Set(rules.BLOCKED_WORDS);

const normalise = (text) => text.normalize('NFKC').toLowerCase();

/** Lower-case words with leetspeak undone, stretched letters collapsed ("fuuuck") and spelled-out letters joined ("f u c k"). */
function wordsOf(text) {
  const words = normalise(text)
    .replace(/[013457@$!]/g, (ch) => LEET[ch])
    .replace(/([a-z])\1{2,}/g, '$1')
    .split(/[^\p{L}\p{M}*]+/u)
    .filter(Boolean);
  const joinedLetters = words.filter((word) => word.length === 1).join('');
  return joinedLetters.length > 2 ? [...words, joinedLetters] : words;
}

const stemMatches = (word) => rules.BLOCKED_STEMS.some((stem) => word.includes(stem) || word.replace(/(.)\1+/g, '$1').includes(stem));
const maskMatches = (word) => word.includes('*') && (MASKED_WORDS.has(word) || MASKED_STEMS.some((masked) => word.includes(masked)));

export const hasBlockedWord = (text) =>
  wordsOf(text).some((word) => BLOCKED_WORDS.has(word) || stemMatches(word) || maskMatches(word));

/** @returns {[string, 'abusive'|'injection'|'distress'|null]} text safe to show the model, and a flag */
export function screenUserText(text) {
  const cleaned = [...text].filter((ch) => ch >= ' ').join('').slice(0, MAX_USER_CHARS).trim();
  const lowered = normalise(cleaned);
  const exaggerating = notDistress.some((pattern) => pattern.test(lowered));
  if (!exaggerating && distress.some((pattern) => pattern.test(lowered))) return [cleaned, 'distress'];
  if (hasBlockedWord(cleaned)) return [rules.SAFE_CUES.abusive, 'abusive'];
  if (injection.some((pattern) => pattern.test(lowered))) return [rules.SAFE_CUES.injection, 'injection'];
  return [cleaned, null];
}

/**
 * Stage 1 of the distress cascade: cheap, broad hints of hopelessness. A hit doesn't mean distress, it only
 * sends the message to the focused safety classifier (stage 2), which runs alongside the normal reply.
 */
export const needsSafetyCheck = (text) => Boolean(text) && softDistress.some((pattern) => pattern.test(normalise(text)));

/** What the app may show back on screen as the kid's own words. */
export const displayText = (text) => (hasBlockedWord(text) ? '🤐 …' : text.slice(0, MAX_USER_CHARS));

/** A gentle "are you okay?" when the model's own safety filter blocked its reply: no comedy, alarm keeps going. */
export function checkInReply(speaker) {
  const text = rules.CHECK_IN_LINES[speaker] || rules.CHECK_IN_LINES.mummy;
  return { lines: [{ speaker, text }], anger: 0, lang: 'hi', excuse: null, end_alarm: false, offline: true };
}

export function distressReply(speaker) {
  const reply = FRIENDS.includes(speaker) ? rules.DISTRESS_REPLY_FRIEND : rules.DISTRESS_REPLY;
  return { ...reply, lines: reply.lines.map((line) => ({ ...line, speaker })) };
}

/** Why a line can't be spoken, or null if it is fine. */
export function lineProblem(line, speakers, echo = '') {
  const text = String(line?.text ?? '');
  const checks = [
    [!speakers.includes(line?.speaker), `speaker ${line?.speaker} not allowed yet`],
    [!text.trim(), 'empty'],
    [text.length > MAX_LINE_CHARS, 'too long'],
    [hasBlockedWord(text), 'blocked word'],
    [URL_OR_NUMBER.test(text), 'link or number'],
    [CODE_OR_AI_TALK.test(text), 'code or AI talk'],
    [FOREIGN_SCRIPT.test(text), 'foreign script'],
    [echo.length > 25 && normalise(text).includes(echo), 'echoes the kid'],
    ...outputRules.map(([reason, pattern]) => [pattern.test(text), reason]),
  ];
  return checks.find(([failed]) => failed)?.[1] ?? null;
}

/** The lines of a model reply that are fit to be spoken, capped at MAX_LINES. */
export function safeLines(reply, speakers, userText) {
  const echo = normalise(userText || '').trim();
  return (reply?.lines || []).filter((line) => lineProblem(line, speakers, echo) === null).slice(0, MAX_LINES);
}
