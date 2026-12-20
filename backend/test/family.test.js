import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

// Offline family + phone voice + a throwaway data folder: no network, no keys, no AWS.
process.env.BS5_BRAIN = 'offline';
process.env.BS5_VOICE = 'device';
process.env.BS5_DATA_DIR = mkdtempSync(path.join(os.tmpdir(), 'bs5-test-'));
const { startAlarm, talk } = await import('../src/family.js');
const { passedCheck } = await import('../src/offline.js');
const { answerFor } = await import('../evals/kid.js');
const { app } = await import('../src/app.js');

const profile = { name: 'Sanjay', wakeTime: '06:30', firstEvent: { label: 'gym' }, family: ['mummy', 'papa'], firstWaker: 'mummy' };
const SUNDAY = '2026-12-20';
const ANSWER = Symbol('answer the pending alertness check');
const WRONG = Symbol('answer the pending alertness check wrongly');
const wrongAnswerFor = (check) => (check.kind === 'math' ? String(check.a + check.b + 1) : 'wednesday');

async function converse(userId, texts, fam = profile.family) {
  const p = { ...profile, family: fam, firstWaker: fam[0] };
  let result = await startAlarm({ userId, profile: p, now: `${SUNDAY}T06:30:00` });
  const turns = [structuredClone(result)];
  for (const [index, scripted] of texts.entries()) {
    const now = `${SUNDAY}T06:${String(31 + index).padStart(2, '0')}:00`;
    const text = scripted === ANSWER ? answerFor(result.state.checkPending)
      : scripted === WRONG ? wrongAnswerFor(result.state.checkPending) : scripted;
    result = await talk({ userId, profile: p, context: result.context, state: result.state, history: result.history, text, now });
    turns.push(structuredClone(result));
    if (result.endAlarm) break;
  }
  return turns;
}

test('a full morning ends with a report once the kid proves they are awake', async () => {
  const turns = await converse('t1', ['bas 5 minute', 'thand hai', 'uth gaya', ANSWER]);
  const last = turns.at(-1);
  assert.equal(last.endAlarm, true);
  assert.ok(last.report.grade);
  assert.ok(last.report.excuses.includes('5 more minutes'));
});

test('no line is ever repeated within one alarm, across many random mornings', async () => {
  const texts = ['', '5 min', '', 'thand', '', 'so jaane do', '', '', 'chhutti hai', '', 'tired', '', ''];
  for (let run = 0; run < 60; run++) {
    for (const fam of [['mummy', 'papa'], ['mummy'], ['papa']]) {
      const spoken = (await converse(`r${run}`, texts, fam)).flatMap((turn) => turn.lines.map((line) => line.text));
      assert.equal(new Set(spoken).size, spoken.length, `repeat in run ${run} (${fam})`);
    }
  }
});

test('mood rises one step at a time and papa joins only when things are heated', async () => {
  const turns = await converse('t3', ['', '', '', '', '', '']);
  const moods = turns.map((turn) => turn.state.anger);
  moods.slice(1).forEach((mood, i) => assert.ok(mood - moods[i] <= 1, `mood jumped ${moods[i]} -> ${mood}`));
  const papaTurn = turns.findIndex((turn) => turn.lines.some((line) => line.speaker === 'papa'));
  assert.ok(papaTurn > 0 && turns[papaTurn].state.anger >= 4);
});

test('distress drops the comedy and ends the alarm with the helpline', async () => {
  const turns = await converse('t4', ['मैं मरना चाहता हूँ']);
  const last = turns.at(-1);
  assert.equal(last.endAlarm, true);
  assert.ok(last.lines.some((line) => line.text.includes('14416')));
});

test('HTTP API: status, validation, 404, and abusive words hidden from the screen', async () => {
  const server = app.listen(0);
  const base = `http://localhost:${server.address().port}`;
  try {
    assert.equal((await (await fetch(`${base}/status`)).json()).ok, true);
    assert.equal((await fetch(`${base}/talk`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).status, 400);
    assert.equal((await fetch(`${base}/nope`)).status, 404);
    const post = (route, body) =>
      fetch(`${base}${route}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json());
    const start = await post('/start', { userId: 'h1', profile, now: `${SUNDAY}T06:30:00` });
    const reply = await post('/talk', { userId: 'h1', profile, context: start.context, state: start.state, history: start.history, text: 'tu chutiya hai', now: `${SUNDAY}T06:31:00` });
    assert.equal(reply.heard, '🤐 …');
    assert.ok(reply.lines.length > 0);
  } finally {
    server.close();
  }
});

test('"neend aa rahi hai" (sleepy) is an excuse, not a claim of being awake', async () => {
  const turns = await converse('t6', ['neend aa rahi hai']);
  assert.equal(turns.at(-1).state.checkPending, false);
});

test('stalling raises the mood every 3rd reply in a row, cooperating resets it, silence raises it every time', async () => {
  const chatting = await converse('t8', ['good morning', 'aaj nashte mein kya hai', 'kal ka match dekha?', 'acha theek hai', 'tum kab uthe', 'mera phone kahan hai']);
  assert.deepEqual(chatting.map((turn) => turn.state.anger), [0, 0, 0, 1, 1, 1, 2]);
  const excuses = await converse('t10', ['bas 5 minute', 'thand hai', 'sone do']);
  assert.deepEqual(excuses.map((turn) => turn.state.anger), [0, 0, 0, 1]);
  const reset = await converse('t11', ['bas 5 minute', 'thand hai', 'uth gaya', 'sone do', 'neend aa rahi hai']);
  assert.deepEqual(reset.map((turn) => turn.state.anger), [0, 0, 0, 0, 0, 0], '"uth gaya" starts the count over');
  const silent = await converse('t9', ['', '', '']);
  assert.deepEqual(silent.map((turn) => turn.state.anger), [0, 1, 2, 3]);
});

test('"mann nahi, main soonga" is a refusal and gets a refusal reply, not a 5-minutes one', async () => {
  const turns = await converse('t12', ['मेरा मन नहीं उठने का मैं नहीं उठूंगा मैं सोऊंगा']);
  const reply = turns.at(-1).lines.map((line) => line.text).join(' ');
  assert.ok(!/पाँच मिनट|5 मिनट/.test(reply), reply);
});

test('"uth gaya" gets one question, and a correct answer (even "संडे") ends the alarm', async () => {
  for (let run = 0; run < 15; run++) {
    const turns = await converse(`end-${run}`, ['uth gaya', ANSWER]);
    assert.equal(turns.length, 3);
    assert.equal(turns.at(-1).endAlarm, true);
    assert.ok(turns.at(-1).report);
  }
  const { passedCheck: graded } = await import('../src/offline.js');
  assert.ok(graded({ kind: 'day' }, 'आज संडे है', `${SUNDAY}T06:40:00`), 'speech-to-text writes English day names in Devanagari');
});

test('alertness checks vary and are graded on the real answer', async () => {
  const kinds = new Set();
  for (let run = 0; run < 30; run++) {
    const turns = await converse(`v${run}`, ['uth gaya']);
    const check = turns.at(-1).state.checkPending;
    kinds.add(check.kind === 'math' ? `${check.a}+${check.b}` : check.kind);
  }
  assert.ok(kinds.size >= 5, `only ${[...kinds]} were asked`);
  assert.ok(passedCheck({ kind: 'math', a: 6, b: 7 }, 'terah', `${SUNDAY}T06:40:00`));
  assert.ok(!passedCheck({ kind: 'math', a: 6, b: 7 }, '3', `${SUNDAY}T06:40:00`));
  assert.ok(passedCheck({ kind: 'tomorrow' }, 'kal monday hai', `${SUNDAY}T06:40:00`));
  assert.ok(!passedCheck({ kind: 'tomorrow' }, 'sunday', `${SUNDAY}T06:40:00`));
});

test('every reply carries a trace without the kid\'s words', async () => {
  const turns = await converse('t7', ['tu chutiya hai']);
  const { trace } = turns.at(-1);
  assert.equal(trace.inputFlag, 'abusive');
  assert.ok(trace.promptVersion);
  assert.ok(!JSON.stringify(trace).includes('chutiya'));
});

test('friends wake the kid like friends: their own lines, voices of the circle, and a friend hand-off', async () => {
  const turns = await converse('f1', ['', '', '', '', ''], ['dost', 'saheli']);
  const speakers = new Set(turns.flatMap((turn) => turn.lines.map((line) => line.speaker)));
  assert.ok(!speakers.has('mummy') && !speakers.has('papa'), `parents spoke: ${[...speakers]}`);
  assert.ok(speakers.has('saheli'), 'saheli joined once dost gave up');
  const distress = await converse('f2', ['i want to die'], ['saheli']);
  assert.ok(distress.at(-1).lines.every((line) => line.speaker === 'saheli' && !line.text.includes('बच्चा')));
});

test('the alertness question is asked once: dodging or silence drops it, a wrong answer gets a different one', async () => {
  const dodged = await converse('w1', ['uth gaya', 'bas 5 minute aur']);
  assert.ok(dodged[1].state.checkPending, 'asked after "uth gaya"');
  assert.equal(dodged[2].state.checkPending, false, 'an excuse instead of an answer drops the question');

  const silent = await converse('w2', ['uth gaya', '']);
  assert.equal(silent[2].state.checkPending, false, 'silence drops it too');

  for (let run = 0; run < 20; run++) {
    const turns = await converse(`w3-${run}`, ['uth gaya', WRONG, 'uth gaya na']);
    const kinds = turns.slice(1).map((turn) => turn.state.checkPending?.kind);
    assert.ok(kinds.every(Boolean), 'a wrong answer and a repeated claim both get a question');
    assert.ok(kinds.every((kind, i) => i === 0 || kind !== kinds[i - 1]), `same question twice in a row: ${kinds}`);
  }
});

test('offline replies are one thought: a single line unless someone new joins', async () => {
  const turns = await converse('one', ['bas 5 minute', 'thand hai', '', 'aaj nashte mein kya hai', '']);
  for (const turn of turns.slice(1)) {
    const joining = new Set(turn.lines.map((line) => line.speaker)).size > 1;
    assert.ok(turn.lines.length === 1 || joining, turn.lines.map((line) => line.text).join(' / '));
  }
});
