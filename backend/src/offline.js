// Rule-based family used when no AI brain is configured or the AI fails for a turn.
// Same reply shape as the AI, never repeats a line within one alarm, answers the kid's actual
// excuse, and keeps talking when the kid goes quiet.
import L from './data/offline-lines.json' with { type: 'json' };
const INTENTS = L.INTENT_PATTERNS.map(([intent, pattern]) => [intent, new RegExp(pattern)]);
const RECENT_LINES_KEPT = 40;
const HANDOFF_MOOD = 4;

const pick = (items) => items[Math.floor(Math.random() * items.length)];
const fill = (text, values) => text.replace(/\{(\w+)\}/g, (_, key) => values[key] ?? '');

/** What the kid's words mean: 'awake', 'sick', 'snooze', 'cold', ... or 'silence' / 'other'. */
export function kidIntent(text) {
  const lowered = text.toLowerCase();
  if (!lowered.trim()) return 'silence';
  return INTENTS.find(([, pattern]) => pattern.test(lowered))?.[0] ?? 'other';
}

const intentOf = (text, flag) => (flag === 'abusive' || flag === 'injection' ? flag : kidIntent(text));

const CHECK_KINDS = Object.keys(L.ALERTNESS_QUESTIONS);
const randomDigit = () => 3 + Math.floor(Math.random() * 7);
const DAY_MS = 24 * 60 * 60 * 1000;
const weekday = (date) => date.toLocaleDateString('en-US', { weekday: 'long' });

/** A fresh alertness question: today's day, tomorrow's day, or a random sum, avoiding kinds already asked. */
export function newAlertnessCheck(askedKinds = []) {
  const unused = CHECK_KINDS.filter((kind) => !askedKinds.includes(kind));
  const kind = pick(unused.length ? unused : CHECK_KINDS.filter((option) => option !== askedKinds.at(-1)));
  return kind === 'math' ? { kind, a: randomDigit(), b: randomDigit() } : { kind };
}

const NUMBER_WORDS = new Set(Object.values(L.NUMBER_WORDS).flat());
const DAY_WORDS = new Set(Object.values(L.DAY_NAMES).flat());
const wordsIn = (text) => text.toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u);

/**
 * Did the kid try to answer this question (a number for a sum, a day for a day), or just say something else?
 * "bas 5 minute" has a number in it, but it is a snooze, not an answer.
 */
export function isAnswerAttempt(pending, text) {
  const check = asCheck(pending);
  const words = wordsIn(text);
  if (check.kind !== 'math') return words.some((word) => DAY_WORDS.has(word));
  return kidIntent(text) !== 'snooze' && (/\d/.test(text) || words.some((word) => NUMBER_WORDS.has(word)));
}

// Older clients may still send a pending check as a plain string.
export const asCheck = (check) => (typeof check === 'string' ? (check === 'math' ? { kind: 'math', a: 7, b: 8 } : { kind: check }) : check);

/** The check in plain English, for the AI prompt. */
export function describeCheck(check) {
  if (check.kind === 'math') return `what is ${check.a} + ${check.b}`;
  return check.kind === 'tomorrow' ? 'what day of the week it will be tomorrow' : 'what day of the week it is today';
}

/** A line not said yet this alarm: from options first, then from backup; repeats only as a last resort. */
function fresh(options, used, backup = []) {
  let unused = options.filter((option) => !used.includes(option));
  if (!unused.length) unused = backup.filter((option) => !used.includes(option));
  const choice = pick(unused.length ? unused : options);
  used.push(choice);
  used.splice(0, Math.max(0, used.length - RECENT_LINES_KEPT));
  return choice;
}

const say = (speaker, options, used, values, backup) => ({ speaker, text: fill(fresh(options, used, backup), values) });
const angryLines = (speaker) => L.NAGS[speaker].slice(2).flat();

export function passedCheck(pending, text, nowIso) {
  const check = asCheck(pending);
  const lowered = text.toLowerCase();
  if (check.kind === 'math') {
    const words = lowered.split(/[^\p{L}\p{M}\p{N}]+/u);
    return (L.NUMBER_WORDS[check.a + check.b] || []).some((answer) => words.includes(answer));
  }
  const now = new Date(nowIso || Date.now());
  const day = weekday(check.kind === 'tomorrow' ? new Date(now.getTime() + DAY_MS) : now);
  return L.DAY_NAMES[day].some((word) => lowered.includes(word));
}

/**
 * `mood` is the level the conversation engine chose for this turn (silence and excuse streaks raise it).
 * `wake` is the engine's alertness decision: { status: 'claimed' | 'passed' | 'wrong' | null, check }.
 */
export function offlineReply(profile, state, userText, nowIso, flag = null, mood = state.anger ?? 0, wake = {}) {
  const name = profile.name || 'बेटा';
  const purpose = (profile.firstEvent?.label || '').trim();
  const family = profile.family?.length ? profile.family : ['mummy'];
  const speaker = state.speaker || profile.firstWaker || family[0];
  const anger = mood;
  const used = (state.used ||= []);
  const values = { name, purpose };
  const reply = (lines, newAnger, extra = {}) => ({
    lines, anger: newAnger, lang: 'hi', excuse: null, end_alarm: false, offline: true, ...extra,
  });

  if (userText === null) return reply([say(speaker, L.NAGS[speaker][0], used, values)], 0);

  if (wake.status === 'passed') {
    return reply([say(speaker, L.WAKE_CLOSINGS[speaker] || L.WAKE_CLOSINGS.mummy, used, values)], Math.max(anger - 1, 0), {
      end_alarm: true,
      review: `${state.snoozes ?? 0} बार snooze, फिर भी उठ गया. Progress है!`,
    });
  }
  const ask = (check) => say(speaker, L.ALERTNESS_QUESTIONS[check.kind], used, { ...values, ...check });
  // A wrong answer gets a light tease and a different question; never the same one again.
  if (wake.status === 'wrong') return reply([say(speaker, L.ALERTNESS_RETRY, used, values), ask(wake.check)], anger, { checkPending: wake.check });
  if (wake.status === 'claimed') return reply([ask(wake.check)], anger, { checkPending: wake.check });

  const intent = intentOf(userText, flag);
  if (intent === 'sick') {
    return reply([{ speaker, text: L.SICK_REPLY[speaker] || L.SICK_REPLY.mummy }], 0, {
      excuse: 'feeling unwell', end_alarm: true, review: 'आज की छुट्टी approved. Get well soon!',
    });
  }

  // One thought per reply: an answer to what the kid said, or one reaction to the silence. Two unrelated lines
  // in a row ("thand hai? sweater pehen." + "gym yaad hai na?") sound like two people talking past each other.
  const fallbackOpeners = L.EXCUSE_REPLIES.other[speaker];
  const purposeNags = purpose && anger >= 1 && anger <= 3 ? L.PURPOSE_NAGS[speaker] : [];
  // Mood-0 nags are wake-up openers ("good morning"); mid-conversation the gentlest nag is level 1.
  const nags = L.NAGS[speaker][Math.max(anger, 1)];
  const opener = intent === 'silence'
    ? say(speaker, [...L.SILENCE_CALLS[speaker], ...nags, ...purposeNags], used, values, angryLines(speaker))
    : say(speaker, L.EXCUSE_REPLIES[intent]?.[speaker] ?? fallbackOpeners, used, values, fallbackOpeners);
  let lines = [opener];

  const joined = state.joined || [speaker];
  const newcomer = family.find((member) => !joined.includes(member));
  if (anger >= HANDOFF_MOOD && newcomer) {
    lines = [
      opener,
      say(speaker, L.CALL_OUT[speaker], used, values),
      say(newcomer, L.NAGS[newcomer][anger], used, values, angryLines(newcomer)),
    ];
  }
  return reply(lines, anger, { excuse: L.EXCUSE_LABELS[intent] ?? null });
}
