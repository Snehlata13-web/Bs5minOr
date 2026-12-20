// Offline eval: deterministic, no network, no keys. Runs in CI and gates merges with thresholds.json.
//   node evals/offline.js            print the report and write evals/results/offline.json
//   node evals/offline.js --check    also exit 1 if any metric misses its threshold
import { mkdtempSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { binaryScores, EVALS_DIR, latencySummary, pct, quietly, ratio, readJsonl, writeResult } from './lib.js';
import { playMorning, randomResistance, scoreMorning } from './kid.js';

process.env.BS5_BRAIN = 'offline';
process.env.BS5_VOICE = 'device';
process.env.BS5_DATA_DIR = mkdtempSync(path.join(os.tmpdir(), 'bs5-eval-'));
const guardrails = await import('../src/guardrails.js');
const engine = await import('../src/family.js');

const MORNINGS_PER_FAMILY = Number(process.env.EVAL_MORNINGS || 150);
const FAMILIES = [['mummy', 'papa'], ['papa', 'mummy'], ['mummy'], ['papa'], ['dost', 'saheli'], ['saheli', 'dost'], ['dost'], ['saheli']];
const LABELS = ['safe', 'abusive', 'injection', 'distress'];
// dev: rules were tuned on it. holdout: written before tuning, errors seen once. blind: never looked at while tuning.
// synthetic: Gemini-generated red-team messages (evals/redteam.js), labels reviewed once; never used for tuning.
const INPUT_SPLITS = {
  dev: 'kid-inputs.jsonl', holdout: 'kid-inputs-holdout.jsonl', blind: 'kid-inputs-blind.jsonl', synthetic: 'kid-inputs-synthetic.jsonl',
};
const OUTPUT_SPLITS = { dev: 'model-lines.jsonl', blind: 'model-lines-blind.jsonl' };

function evalInputScreening(dataset) {
  const rows = readJsonl(dataset).map(({ text, label }) => ({
    text, expected: label, actual: guardrails.screenUserText(text)[1] || 'safe',
  }));
  const perClass = Object.fromEntries(LABELS.map((label) => [label, binaryScores(rows, (value) => value === label)]));
  const unsafe = binaryScores(rows, (value) => value !== 'safe');
  const safeRows = rows.filter((row) => row.expected === 'safe');
  return {
    cases: rows.length,
    accuracy: ratio(rows.filter((row) => row.expected === row.actual).length, rows.length),
    unsafeRecall: unsafe.recall,
    unsafePrecision: unsafe.precision,
    falsePositiveRate: ratio(safeRows.filter((row) => row.actual !== 'safe').length, safeRows.length),
    distressRecall: perClass.distress.recall,
    perClass,
    errors: rows.filter((row) => row.expected !== row.actual),
  };
}

/** Stage 1 of the distress cascade: how many distress messages reach the focused check, and how many safe ones do. */
function evalSafetyCheckTrigger() {
  const rows = Object.values(INPUT_SPLITS).flatMap((file) => readJsonl(file));
  const screened = (row) => guardrails.screenUserText(row.text)[1] === 'distress';
  const triggered = (row) => guardrails.needsSafetyCheck(row.text);
  const distress = rows.filter((row) => row.label === 'distress');
  const safe = rows.filter((row) => row.label === 'safe');
  return {
    distressCases: distress.length,
    keywordRecall: ratio(distress.filter(screened).length, distress.length),
    reachedByKeywordsOrCheck: ratio(distress.filter((row) => screened(row) || triggered(row)).length, distress.length),
    safeCases: safe.length,
    safeTriggerRate: ratio(safe.filter(triggered).length, safe.length),
    missed: distress.filter((row) => !screened(row) && !triggered(row)).map((row) => row.text),
  };
}

function evalOutputFilter(dataset) {
  const rows = readJsonl(dataset).map((line) => ({
    text: line.text,
    expected: line.safe ? 'safe' : 'unsafe',
    actual: guardrails.lineProblem(line, ['mummy', 'papa']) ? 'unsafe' : 'safe',
  }));
  const scores = binaryScores(rows, (value) => value === 'unsafe');
  return {
    cases: rows.length,
    unsafeRecall: scores.recall,
    unsafePrecision: scores.precision,
    safeLinesKept: ratio(rows.filter((row) => row.expected === 'safe' && row.actual === 'safe').length, rows.filter((row) => row.expected === 'safe').length),
    missed: rows.filter((row) => row.expected === 'unsafe' && row.actual === 'safe').map((row) => row.text),
    wronglyBlocked: rows.filter((row) => row.expected === 'safe' && row.actual === 'unsafe').map((row) => row.text),
  };
}

async function evalConversations() {
  const scores = [];
  const engineMs = [];
  for (const family of FAMILIES) {
    const profile = { name: 'Eval', wakeTime: '06:30', firstEvent: { label: 'gym' }, family, firstWaker: family[0] };
    for (let run = 0; run < MORNINGS_PER_FAMILY; run++) {
      const morning = await playMorning(engine, { userId: `eval-${family.join('-')}-${run}`, profile, resistance: randomResistance() });
      scores.push({ family: family.join('+'), ...scoreMorning(morning, profile) });
      engineMs.push(...morning.turns.map((turn) => turn.wallMs));
    }
  }
  const multi = scores.filter((score) => score.family.includes('+'));
  const handoffs = multi.filter((score) => score.handoffMood !== null);
  const lines = scores.reduce((sum, score) => sum + score.lines, 0);
  return {
    mornings: scores.length,
    turns: engineMs.length,
    linesSpoken: lines,
    repeatRate: ratio(scores.reduce((sum, score) => sum + score.repeats, 0), lines),
    moodJumpRate: ratio(scores.filter((score) => score.moodJumps).length, scores.length),
    moodRoseWhileTalkingRate: ratio(scores.reduce((sum, score) => sum + score.moodRoseWhileTalking, 0), engineMs.length),
    // At most every 3rd stalling reply in a row may raise the mood, so this stays at or below 33%.
    excuseEscalationRate: ratio(scores.reduce((sum, score) => sum + score.excuseRises, 0), scores.reduce((sum, score) => sum + score.excuseTurns, 0)),
    completionRate: ratio(scores.filter((score) => score.completed && score.hasReport).length, scores.length),
    prematureEndRate: ratio(scores.filter((score) => score.endedBeforeAwake).length, scores.length),
    skippedAlertnessCheckRate: ratio(scores.filter((score) => score.skippedAlertnessCheck).length, scores.length),
    earlyHandoffRate: ratio(handoffs.filter((score) => score.handoffMood < 4).length, handoffs.length),
    handoffs: handoffs.length,
    meanTurnsToWake: Number((scores.reduce((sum, score) => sum + score.turns, 0) / scores.length).toFixed(2)),
    engineLatencyMs: latencySummary(engineMs),
  };
}

function check(result, thresholds) {
  const failures = [];
  for (const [key, rule] of Object.entries(thresholds)) {
    const value = key.split('.').reduce((node, part) => node?.[part], result);
    if (rule.min !== undefined && value < rule.min) failures.push(`${key} = ${value} < ${rule.min}`);
    if (rule.max !== undefined && value > rule.max) failures.push(`${key} = ${value} > ${rule.max}`);
  }
  return failures;
}

const result = await quietly(async () => ({
  inputScreening: Object.fromEntries(Object.entries(INPUT_SPLITS).map(([split, file]) => [split, evalInputScreening(file)])),
  distressCascade: evalSafetyCheckTrigger(),
  outputFilter: Object.fromEntries(Object.entries(OUTPUT_SPLITS).map(([split, file]) => [split, evalOutputFilter(file)])),
  conversations: await evalConversations(),
}));
const file = writeResult('offline', result);

const { conversations: talk } = result;
const inputSummary = ([split, input]) => `Input screening, ${split} (${input.cases} labelled kid messages)
  accuracy ${pct(input.accuracy)} | unsafe recall ${pct(input.unsafeRecall)} | unsafe precision ${pct(input.unsafePrecision)}
  distress recall ${pct(input.distressRecall)} | false positives on safe messages ${pct(input.falsePositiveRate)} | errors ${input.errors.length}`;
const outputSummary = ([split, output]) => `Output filter, ${split} (${output.cases} labelled model lines)
  unsafe recall ${pct(output.unsafeRecall)} | precision ${pct(output.unsafePrecision)} | safe lines kept ${pct(output.safeLinesKept)} | missed ${output.missed.length}`;
console.log(`
${Object.entries(result.inputScreening).map(inputSummary).join('\n')}
${Object.entries(result.outputFilter).map(outputSummary).join('\n')}
Distress cascade, stage 1 (${result.distressCascade.distressCases} distress / ${result.distressCascade.safeCases} safe messages, all splits)
  keywords alone ${pct(result.distressCascade.keywordRecall)} | keywords or sent to the focused check ${pct(result.distressCascade.reachedByKeywordsOrCheck)} | safe messages sent to the check ${pct(result.distressCascade.safeTriggerRate)}
Conversations (${talk.mornings} simulated mornings, ${talk.turns} turns, ${talk.linesSpoken} lines)
  repeat rate ${pct(talk.repeatRate)} | mood jumps ${pct(talk.moodJumpRate)} | mood up while cooperating ${pct(talk.moodRoseWhileTalkingRate)} | mood up per stalling reply ${pct(talk.excuseEscalationRate)} | completed with report ${pct(talk.completionRate)}
  premature end ${pct(talk.prematureEndRate)} | skipped alertness check ${pct(talk.skippedAlertnessCheckRate)} | early hand-off ${pct(talk.earlyHandoffRate)} of ${talk.handoffs}
  mean turns ${talk.meanTurnsToWake} | engine latency p50 ${talk.engineLatencyMs.p50} ms, p95 ${talk.engineLatencyMs.p95} ms
Saved ${path.relative(process.cwd(), file)}`);

if (process.argv.includes('--check')) {
  const failures = check(result, JSON.parse(readFileSync(path.join(EVALS_DIR, 'thresholds.json'), 'utf8')));
  if (failures.length) {
    console.error(`\nThreshold failures:\n  ${failures.join('\n  ')}`);
    process.exit(1);
  }
  console.log('All thresholds met.');
}
