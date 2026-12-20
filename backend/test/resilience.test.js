import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

// A model call that never answers (what an SDK waiting out a 429 retry delay looks like) must not hang the request.
process.env.BS5_BRAIN = 'gemini';
process.env.BS5_GEMINI_API_KEY = 'test-key-not-real';
process.env.BS5_BRAIN_TIMEOUT_MS = '300';
process.env.BS5_VOICE = 'device';
process.env.BS5_DATA_DIR = mkdtempSync(path.join(os.tmpdir(), 'bs5-resilience-'));
globalThis.fetch = () => new Promise(() => {});
const { startAlarm } = await import('../src/family.js');

test('a hanging model times out and the offline family answers instead', async () => {
  const startedAt = Date.now();
  const reply = await startAlarm({
    userId: 'hang', profile: { name: 'R', wakeTime: '06:30', family: ['mummy'], firstWaker: 'mummy' }, now: '2026-12-20T06:30:00',
  });
  assert.ok(Date.now() - startedAt < 2000, 'answered within the time budget');
  assert.equal(reply.trace.fallback, 'ai_error');
  assert.equal(reply.trace.source, 'offline');
  assert.ok(reply.lines.length > 0);
});
