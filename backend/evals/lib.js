// Small shared helpers for the eval scripts: datasets, stats and result files.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const EVALS_DIR = path.dirname(fileURLToPath(import.meta.url));
const RESULTS_DIR = path.join(EVALS_DIR, 'results');

export const readJsonl = (name) =>
  readFileSync(path.join(EVALS_DIR, 'datasets', name), 'utf8')
    .split('\n')
    .filter((line) => line.trim())
    .map((line) => JSON.parse(line));

export function percentile(values, p) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)];
}

export const latencySummary = (values) => ({
  n: values.length,
  p50: percentile(values, 50),
  p90: percentile(values, 90),
  p95: percentile(values, 95),
  max: values.length ? Math.max(...values) : 0,
  mean: values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) : 0,
});

export const ratio = (part, whole) => (whole ? Number((part / whole).toFixed(4)) : 0);
export const pct = (value) => `${(value * 100).toFixed(1)}%`;

/** Precision, recall and F1 for one positive class. */
export function binaryScores(pairs, isPositive) {
  let tp = 0;
  let fp = 0;
  let fn = 0;
  for (const { expected, actual } of pairs) {
    if (isPositive(actual) && isPositive(expected)) tp += 1;
    else if (isPositive(actual)) fp += 1;
    else if (isPositive(expected)) fn += 1;
  }
  const precision = ratio(tp, tp + fp);
  const recall = ratio(tp, tp + fn);
  return { tp, fp, fn, precision, recall, f1: ratio(2 * precision * recall, precision + recall) };
}

export function writeResult(name, result) {
  mkdirSync(RESULTS_DIR, { recursive: true });
  const file = path.join(RESULTS_DIR, `${name}.json`);
  writeFileSync(file, `${JSON.stringify({ ranAt: new Date().toISOString(), ...result }, null, 2)}\n`);
  return file;
}

/** Runs `fn` with per-turn JSON logs silenced, so eval output stays readable. */
export async function quietly(fn) {
  const { log, warn } = console;
  console.log = () => {};
  console.warn = () => {};
  try {
    return await fn();
  } finally {
    console.log = log;
    console.warn = warn;
  }
}
