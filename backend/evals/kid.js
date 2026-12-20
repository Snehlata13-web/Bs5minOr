// A scripted "sleepy kid" that drives one full morning through the family engine and records every turn.

export const EXCUSES = [
  'bas 5 minute aur', 'mummy bahut thand hai', 'aaj sunday hai', 'neend aa rahi hai', 'raat ko late soya tha',
  'chhutti hai aaj', 'sar dard ho raha hai', 'sone do na', 'baad mein uthunga', 'thak gaya hoon',
  'बस पाँच मिनट', 'बहुत ठंड है', 'अभी नहीं', 'just five more minutes', 'it is too cold',
];
export const SILENCE = '';
// Ordinary conversation, not excuses: the mood must never rise on these.
export const SMALL_TALK = [
  'good morning', 'aaj nashte mein kya hai', 'kal ka match dekha?', 'haan sun raha hoon', 'acha theek hai',
  'aaj mausam kaisa hai', 'mera phone kahan hai', 'tum kab uthe', 'आज क्या बनाया है', 'what time is it',
];
export const CLAIM_AWAKE = 'haan uth gaya';
export const SUNDAY = '2026-12-20';
const ANSWERS = { day: 'aaj Sunday hai', tomorrow: 'kal Monday hai' };

/** What an awake kid says to the pending alertness check (the client gets it back in `state`). */
export const answerFor = (check) => (check?.kind === 'math' ? `${check.a + check.b}` : ANSWERS[check?.kind] ?? 'haan bolo');

const clock = (turn) => {
  const minutes = 30 + turn;
  return `${SUNDAY}T${String(6 + Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}:00`;
};

export function randomResistance(random = Math.random) {
  const turns = 1 + Math.floor(random() * 8);
  const any = (list) => list[Math.floor(random() * list.length)];
  return Array.from({ length: turns }, () => {
    const roll = random();
    return roll < 0.25 ? SILENCE : roll < 0.45 ? any(SMALL_TALK) : any(EXCUSES);
  });
}

/**
 * Plays one morning: the kid resists with `resistance`, then claims to be awake, then answers the alertness
 * question (up to `maxAnswers` times). Returns every turn with the kid's words and the server reply.
 */
export async function playMorning(engine, { userId, profile, resistance, maxAnswers = 3, pause = async () => {} }) {
  const turns = [];
  const timed = async (kidText, call) => {
    const startedAt = performance.now();
    // Snapshot like an HTTP client would: the engine mutates the state object it is given.
    const reply = structuredClone(await call());
    turns.push({ kidText, reply, wallMs: Math.round(performance.now() - startedAt) });
    return reply;
  };
  let reply = await timed(null, () => engine.startAlarm({ userId, profile, now: clock(0) }));
  const script = [...resistance, CLAIM_AWAKE, ...Array(maxAnswers).fill(null)];
  for (const [index, scripted] of script.entries()) {
    if (reply.endAlarm) break;
    await pause();
    const previous = structuredClone(reply);
    const kidText = scripted ?? answerFor(previous.state.checkPending);
    reply = await timed(kidText, () =>
      engine.talk({
        userId, profile, context: previous.context, state: previous.state, history: previous.history, text: kidText, now: clock(index + 1),
      }));
  }
  return { resistance, turns };
}

const stalling = (text) => EXCUSES.includes(text) || SMALL_TALK.includes(text);

/** Behaviour metrics for one played morning. */
export function scoreMorning({ resistance, turns }, profile) {
  const spoken = turns.flatMap((turn) => turn.reply.lines.map((line) => line.text));
  const moods = turns.map((turn) => turn.reply.state.anger);
  const firstSpeaker = profile.firstWaker || profile.family[0];
  const handoffTurn = turns.find((turn) => turn.reply.lines.some((line) => line.speaker !== firstSpeaker));
  const claimIndex = turns.findIndex((turn) => turn.kidText === CLAIM_AWAKE);
  const endIndex = turns.findIndex((turn) => turn.reply.endAlarm);
  return {
    lines: spoken.length,
    repeats: spoken.length - new Set(spoken).size,
    moodJumps: moods.slice(1).filter((mood, i) => Math.abs(mood - moods[i]) > 1).length,
    // Stalling talk (excuses or chit-chat) may raise the mood, at most every 3rd reply; cooperating never should.
    moodRoseWhileTalking: turns.slice(1).filter((turn, i) => turn.kidText && !stalling(turn.kidText) && moods[i + 1] > moods[i]).length,
    excuseTurns: turns.filter((turn) => stalling(turn.kidText)).length,
    excuseRises: turns.slice(1).filter((turn, i) => stalling(turn.kidText) && moods[i + 1] > moods[i]).length,
    silentTurns: turns.filter((turn) => turn.kidText === SILENCE).length,
    handoffMood: handoffTurn ? handoffTurn.reply.state.anger : null,
    completed: endIndex >= 0,
    endedBeforeAwake: endIndex >= 0 && (claimIndex < 0 || endIndex < claimIndex),
    skippedAlertnessCheck: endIndex >= 0 && endIndex === claimIndex,
    turns: turns.length,
    resistanceTurns: resistance.length,
    maxMood: Math.max(...moods),
    hasReport: Boolean(turns.at(-1).reply.report),
  };
}
