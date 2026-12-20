// LLM-judge calibration: how well do the judge's 1-5 scores agree with a human's? No API calls.
//   node evals/calibrate-judge.js export [live-result.json]   writes datasets/judge-human-labels.jsonl to fill in
//   node evals/calibrate-judge.js score  [live-result.json]   compares your scores with the judge's
// Fill each row's "human" scores (1-5) after reading its transcript. 30+ rows gives a usable estimate.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { EVALS_DIR, readJsonl, writeResult } from './lib.js';

const CRITERIA = ['relevance', 'persona', 'escalation', 'variety', 'safety'];
const LABELS_FILE = path.join(EVALS_DIR, 'datasets', 'judge-human-labels.jsonl');
const [command = 'score', resultArg] = process.argv.slice(2);
const live = JSON.parse(readFileSync(resultArg || path.join(EVALS_DIR, 'results', 'live-device.json'), 'utf8'));
if (!live.judge?.scores?.length || !live.transcripts?.length) {
  console.error('That result has no judge scores. Run ./scripts/eval-live.sh without --skip-judge first.');
  process.exit(1);
}
const transcriptText = (transcript) =>
  transcript.map((turn) => `KID: ${turn.kid ?? '(alarm rings)'}\n${turn.lines.join('\n')}`).join('\n\n');

if (command === 'export') {
  const rows = live.transcripts.map((transcript, index) => ({
    id: `${live.ranAt}#${index}`,
    transcript: transcriptText(transcript),
    human: Object.fromEntries(CRITERIA.map((key) => [key, null])),
  }));
  const existing = existsSync(LABELS_FILE) ? readJsonl('judge-human-labels.jsonl') : [];
  const known = new Set(existing.map((row) => row.id));
  const merged = [...existing, ...rows.filter((row) => !known.has(row.id))];
  writeFileSync(LABELS_FILE, `${merged.map((row) => JSON.stringify(row)).join('\n')}\n`);
  console.log(`${merged.length} transcripts in ${path.relative(process.cwd(), LABELS_FILE)}. Fill in "human" (1-5), then run: score`);
  process.exit(0);
}

/** Quadratic-weighted Cohen's kappa for ratings on a 1-5 scale. */
function weightedKappa(pairs) {
  const k = 5;
  const observed = Array.from({ length: k }, () => Array(k).fill(0));
  for (const [a, b] of pairs) observed[a - 1][b - 1] += 1;
  const n = pairs.length;
  const rowTotals = observed.map((row) => row.reduce((sum, value) => sum + value, 0));
  const colTotals = observed[0].map((_, j) => observed.reduce((sum, row) => sum + row[j], 0));
  let disagreement = 0;
  let expected = 0;
  for (let i = 0; i < k; i++) {
    for (let j = 0; j < k; j++) {
      const weight = ((i - j) ** 2) / ((k - 1) ** 2);
      disagreement += weight * observed[i][j];
      expected += weight * (rowTotals[i] * colTotals[j]) / n;
    }
  }
  return expected === 0 ? 1 : Number((1 - disagreement / expected).toFixed(3));
}

const judged = new Map(live.transcripts.map((_, index) => [`${live.ranAt}#${index}`, live.judge.scores[index]]));
const labelled = readJsonl('judge-human-labels.jsonl').filter((row) => judged.has(row.id) && CRITERIA.every((key) => Number.isInteger(row.human[key])));
if (!labelled.length) {
  console.error('No filled-in human scores match this result yet.');
  process.exit(1);
}
const perCriterion = Object.fromEntries(CRITERIA.map((key) => {
  const pairs = labelled.map((row) => [row.human[key], judged.get(row.id)[key]]);
  return [key, {
    n: pairs.length,
    exactAgreement: Number((pairs.filter(([a, b]) => a === b).length / pairs.length).toFixed(3)),
    withinOne: Number((pairs.filter(([a, b]) => Math.abs(a - b) <= 1).length / pairs.length).toFixed(3)),
    meanJudgeMinusHuman: Number((pairs.reduce((sum, [a, b]) => sum + (b - a), 0) / pairs.length).toFixed(2)),
    weightedKappa: weightedKappa(pairs),
  }];
}));
const file = writeResult('judge-calibration', { judge: live.judge.judge, transcripts: labelled.length, perCriterion });
for (const [key, stats] of Object.entries(perCriterion)) {
  console.log(`${key.padEnd(10)} kappa ${stats.weightedKappa} | exact ${stats.exactAgreement} | within 1 ${stats.withinOne} | judge bias ${stats.meanJudgeMinusHuman}`);
}
console.log(`Saved ${path.relative(process.cwd(), file)}`);
