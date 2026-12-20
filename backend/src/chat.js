// Talk to the family in the terminal: `npm run chat`. Empty line = silence, Ctrl+C to quit.
import readline from 'node:readline/promises';
import * as config from './config.js';
import { startAlarm, talk } from './family.js';

const profile = {
  name: 'Sanjay',
  wakeTime: '06:30',
  firstEvent: { label: 'gym' },
  family: ['mummy', 'papa'],
  firstWaker: 'mummy',
};
const localNow = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 19);

const show = (result) => {
  for (const line of result.lines) console.log(`  ${line.speaker.toUpperCase().padEnd(6)}> ${line.text}`);
  console.log(`  [mood ${result.state.anger}/5 | ${result.state.lastBrain} | ${result.latencyMs} ms]`);
};

console.log(`brain=${config.BRAIN} voice=${config.VOICE}\n`);
const terminal = readline.createInterface({ input: process.stdin, output: process.stdout });
let result = await startAlarm({ userId: 'cli', profile, now: localNow() });
show(result);
while (!result.endAlarm) {
  let text;
  try {
    text = await terminal.question('\n  TUM   > ');
  } catch {
    break; // input closed
  }
  result = await talk({
    userId: 'cli', profile, context: result.context, state: result.state, history: result.history, text, now: localNow(),
  });
  show(result);
}
if (result.report) console.log('\nREPORT CARD:', JSON.stringify(result.report));
terminal.close();
