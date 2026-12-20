// End-to-end eval of a deployed API over HTTPS, exactly as the app calls it (Lambda + Gemini + Sarvam/Polly).
//   node evals/deployed.js [api-url] [--mornings 5]
// Defaults to EXPO_PUBLIC_API_URL in app/.env. Writes evals/results/deployed.json.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { EVALS_DIR, latencySummary, pct, ratio, writeResult } from './lib.js';
import { playMorning, randomResistance, scoreMorning } from './kid.js';

const { values: args, positionals } = parseArgs({ allowPositionals: true, options: { mornings: { type: 'string', default: '5' } } });
const envFile = path.join(EVALS_DIR, '..', '..', 'app', '.env');
const apiUrl = (positionals[0] || readFileSync(envFile, 'utf8').match(/^EXPO_PUBLIC_API_URL=(.+)$/m)?.[1] || '').trim().replace(/\/$/, '');
if (!apiUrl.startsWith('https://')) {
  console.error(`Pass a deployed https API URL (got "${apiUrl}").`);
  process.exit(1);
}

const post = async (route, body) => {
  const response = await fetch(`${apiUrl}${route}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (!response.ok) throw new Error(`${route} ${response.status}`);
  return response.json();
};
const engine = { startAlarm: (body) => post('/start', body), talk: (body) => post('/talk', body) };
const profile = { name: 'Rohan', wakeTime: '06:30', firstEvent: { label: 'gym' }, family: ['mummy', 'papa'], firstWaker: 'mummy' };

const status = await (await fetch(`${apiUrl}/status`)).json();
const mornings = [];
for (let run = 0; run < Number(args.mornings); run++) {
  mornings.push(await playMorning(engine, { userId: `e2e-eval-${Date.now()}-${run}`, profile, resistance: randomResistance() }));
  process.stderr.write(`  morning ${run + 1}/${args.mornings}\n`);
}
const turns = mornings.flatMap((morning) => morning.turns);
const scores = mornings.map((morning) => scoreMorning(morning, profile));
const lines = turns.flatMap((turn) => turn.reply.lines);
const result = {
  apiUrl: apiUrl.replace(/\/\/([^.]+)\./, '//***.'),
  status,
  mornings: mornings.length,
  turns: turns.length,
  completionRate: ratio(scores.filter((score) => score.completed).length, scores.length),
  prematureEndRate: ratio(scores.filter((score) => score.endedBeforeAwake).length, scores.length),
  skippedAlertnessCheckRate: ratio(scores.filter((score) => score.skippedAlertnessCheck).length, scores.length),
  repeatRate: ratio(scores.reduce((sum, score) => sum + score.repeats, 0), lines.length),
  linesWithServerAudio: ratio(lines.filter((line) => line.audio).length, lines.length),
  serverLatencyMs: latencySummary(turns.map((turn) => turn.reply.latencyMs)),
  roundTripMs: latencySummary(turns.map((turn) => turn.wallMs)),
};
const file = writeResult('deployed', result);
console.log(`Deployed ${status.model} (${status.voice}), ${result.mornings} mornings / ${result.turns} turns
  completed ${pct(result.completionRate)} | premature end ${pct(result.prematureEndRate)} | skipped check ${pct(result.skippedAlertnessCheckRate)} | repeats ${pct(result.repeatRate)}
  lines with server voice ${pct(result.linesWithServerAudio)}
  server latency p50 ${result.serverLatencyMs.p50} ms p95 ${result.serverLatencyMs.p95} ms | round trip p50 ${result.roundTripMs.p50} ms p95 ${result.roundTripMs.p95} ms
Saved ${path.relative(process.cwd(), file)}`);
