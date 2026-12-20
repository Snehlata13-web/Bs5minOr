import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

process.env.BS5_BRAIN = 'offline';
process.env.BS5_VOICE = 'device';
process.env.BS5_DATA_DIR = mkdtempSync(path.join(os.tmpdir(), 'bs5-tools-'));
const { createLineParser } = await import('../src/brain.js');
const { buildTools, currentWeather } = await import('../src/tools.js');
const { startAlarm, talk } = await import('../src/family.js');

const reply = '{"lines": [{"speaker": "mummy", "text": "उठ जा बेटा."}, {"speaker": "mummy", "text": "चाय ठंडी हो रही है!"}], "anger": 1}';

test('streamed JSON yields each line as soon as it is complete, whatever the chunk boundaries', () => {
  for (const size of [1, 3, 7, 50]) {
    const seen = [];
    const parser = createLineParser((line) => seen.push(line.text));
    for (let i = 0; i < reply.length; i += size) parser.push(reply.slice(i, i + size));
    assert.deepEqual(seen, ['उठ जा बेटा.', 'चाय ठंडी हो रही है!'], `chunk size ${size}`);
  }
  const early = [];
  const parser = createLineParser((line) => early.push(line.text));
  parser.push(reply.slice(0, reply.indexOf('}') + 1));
  assert.deepEqual(early, ['उठ जा बेटा.'], 'the first line is ready before the rest has arrived');
});

test('get_weather turns Open-Meteo data into a short summary, and is only offered when a city is set', async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url) => ({
    ok: true,
    json: async () => (String(url).includes('geocoding')
      ? { results: [{ name: 'Pune', latitude: 18.5, longitude: 73.8 }] }
      : { current: { temperature_2m: 9.4, apparent_temperature: 7.6, weather_code: 45, is_day: 0 } }),
  });
  try {
    assert.deepEqual(await currentWeather('Pune'), { city: 'Pune', temperatureC: 9, feelsLikeC: 8, condition: 'fog', daylight: false });
  } finally {
    globalThis.fetch = realFetch;
  }
  const names = (userText, extra = {}, profile = { city: 'Pune' }) =>
    buildTools({ profile, state: {}, nowIso: '2026-12-20T06:30:00', turnState: { toolCalls: [] }, userText, ...extra }).map((t) => t.name);
  assert.deepEqual(names('bahut thand hai'), ['get_weather'], 'weather when the cold comes up');
  assert.deepEqual(names('bahut thand hai', {}, { city: '' }), [], 'no city, no weather');
  assert.deepEqual(names('bas 5 minute aur'), ['make_deal'], 'a deal only when the kid bargains');
  assert.deepEqual(names('aaj nashte mein kya hai'), [], 'small talk needs no tools');
  assert.deepEqual(names(''), [], 'no tools on silence or the opening ring');
  assert.deepEqual(names('bas 5 minute aur', { mood: 3 }), [], 'too fed up to bargain');
  assert.deepEqual(names('thand hai', { state: { weather: {} } }), [], 'weather is fetched once per morning');
});

test('make_deal records one deal with its deadline and refuses a second call in the same turn', async () => {
  const turnState = { toolCalls: [], deal: null };
  const [deal] = buildTools({ profile: {}, state: {}, nowIso: '2026-12-20T06:30:00', turnState, userText: 'bas 2 minute' });
  await deal.invoke({ minutes: 2 });
  assert.deepEqual(turnState.deal, { minutes: 2, until: '2026-12-20T06:32:00' });
  assert.ok((await deal.invoke({ minutes: 3 })).refused);
  assert.deepEqual(turnState.deal, { minutes: 2, until: '2026-12-20T06:32:00' });
});

test('when the deal time is over, the wake-up resumes firmly but without a mood jump', async () => {
  const profile = { name: 'R', wakeTime: '06:30', family: ['mummy'], firstWaker: 'mummy' };
  const first = structuredClone(await startAlarm({ userId: 'deal', profile, now: '2026-12-20T06:30:00' }));
  first.state.deal = { minutes: 2, until: '2026-12-20T06:32:00' };
  first.state.anger = 1;
  const after = await talk({ userId: 'deal', profile, context: first.context, state: first.state, history: first.history, text: '', now: '2026-12-20T06:32:05' });
  assert.equal(after.state.deal.over, true);
  assert.equal(after.state.anger, 1);
  assert.equal(after.pauseSeconds, 0);
});

test("an empty reply to something the kid said is treated as the model's safety filter, not a glitch", async () => {
  const { modelBlocked } = await import('../src/family.js');
  assert.equal(modelBlocked({ stopReason: 'endTurn', raw: '' }, 'kuch bacha hi nahi'), true);
  assert.equal(modelBlocked({ stopReason: 'contentFiltered', raw: '' }, 'x'), true);
  assert.equal(modelBlocked({ stopReason: 'endTurn', raw: '{"lines":[]}' }, 'x'), false);
  assert.equal(modelBlocked({ stopReason: 'limitTurns', raw: '' }, 'x'), false, 'a tool loop cut off by the limit is not a block');
  assert.equal(modelBlocked({ stopReason: 'endTurn', raw: '' }, ''), false, 'silence is never a safety signal');
});
