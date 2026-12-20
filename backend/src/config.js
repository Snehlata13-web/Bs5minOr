import path from 'node:path';
import { fileURLToPath } from 'node:url';

const env = process.env;
const here = path.dirname(fileURLToPath(import.meta.url));

export const RUNNING_IN_LAMBDA = Boolean(env.AWS_LAMBDA_FUNCTION_NAME);
export const AWS_PROFILE = env.BS5_AWS_PROFILE || '';
// New "projects" AWS accounts can only create resources in their home Region; India is assigned Sydney.
export const AWS_REGION = env.BS5_AWS_REGION || 'ap-southeast-2';
export const AWS_ENABLED = RUNNING_IN_LAMBDA || Boolean(AWS_PROFILE);

export const GEMINI_API_KEY = env.BS5_GEMINI_API_KEY || '';
export const GEMINI_MODEL_ID = env.BS5_GEMINI_MODEL_ID || 'gemini-3.5-flash-lite';
// The free tier's daily request quota is per model, so a quota error moves on to the next model in this list.
export const GEMINI_FALLBACK_MODEL_IDS = (env.BS5_GEMINI_FALLBACK_MODEL_IDS ?? 'gemini-3.1-flash-lite')
  .split(',').map((id) => id.trim()).filter((id) => id && id !== GEMINI_MODEL_ID);
export const BEDROCK_MODEL_ID = env.BS5_MODEL_ID || 'global.anthropic.claude-haiku-4-5-20251001-v1:0';
// The model's time budget for a whole turn (first answer plus any retry). 15 s of brain + 2 x 6 s Sarvam stays
// inside the 29 s Lambda timeout. Without a cap, the SDK waiting out a 429 retry delay timed requests out (HTTP 500).
export const BRAIN_TIMEOUT_MS = Number(env.BS5_BRAIN_TIMEOUT_MS || 15000);

// Voice each line while the model is still writing the next one. Off only for A/B latency measurements.
export const STREAM_TTS = env.BS5_STREAM_TTS !== 'off';

// USD per 1M tokens on the paid Standard tier (https://ai.google.dev/gemini-api/docs/pricing, checked 2026-12-20).
// The free tier costs nothing; this is what the same traffic would cost once billed.
export const MODEL_PRICES_USD_PER_M = {
  'gemini-3.5-flash-lite': { input: 0.3, output: 2.5 },
  'gemini-3.1-flash-lite': { input: 0.25, output: 1.5 },
};

export const SARVAM_API_KEY = env.BS5_SARVAM_API_KEY || '';
// Sarvam's own top-ranked Hindi personas (female / male) from its v4 Flash best-practices guide.
export const SARVAM_SPEAKERS = {
  mummy: env.BS5_SARVAM_SPEAKER || 'aparna_hi_customer',
  papa: env.BS5_SARVAM_PAPA_SPEAKER || 'shubh_hi_customer',
  // Young "social" personas, so friends sound like friends and not like parents.
  dost: env.BS5_SARVAM_DOST_SPEAKER || 'rehan_hi_social',
  saheli: env.BS5_SARVAM_SAHELI_SPEAKER || 'simran_hi_social_energetic',
};

// "gemini" | "bedrock" | "offline" and "sarvam" | "polly" | "device". Local runs never touch AWS unless
// BS5_AWS_PROFILE is set, so the machine's default (work) credentials are never used by accident.
const defaultBrain = () => (GEMINI_API_KEY ? 'gemini' : AWS_ENABLED ? 'bedrock' : 'offline');
const defaultVoice = () => (SARVAM_API_KEY ? 'sarvam' : AWS_ENABLED ? 'polly' : 'device');
export const BRAIN = env.BS5_BRAIN || defaultBrain();
export const VOICE = env.BS5_VOICE || defaultVoice();
export const AI_BRAINS = ['gemini', 'bedrock'];

export const TABLE_NAME = env.BS5_TABLE || '';
export const LOCAL_DATA_DIR = env.BS5_DATA_DIR || path.join(here, '..', '.data');
export const PORT = Number(env.PORT || 8787);

export const POLLY_VOICES = {
  mummy: parseVoice(env.BS5_MUMMY_VOICE, 'Kiara', 'generative'),
  papa: parseVoice(env.BS5_PAPA_VOICE, 'Aditi', 'standard'),
  // Polly has no male Hindi voice; like papa, dost uses the standard engine with the pitch lowered.
  dost: parseVoice(env.BS5_DOST_VOICE, 'Aditi', 'standard'),
  saheli: parseVoice(env.BS5_SAHELI_VOICE, 'Kajal', 'neural'),
};

function parseVoice(override, voiceId, engine) {
  if (!override) return { voiceId, engine };
  const [id, overrideEngine] = override.split('/');
  return { voiceId: id, engine: overrideEngine || 'neural' };
}

export async function awsCredentials() {
  if (!AWS_PROFILE || RUNNING_IN_LAMBDA) return undefined;
  const { fromIni } = await import('@aws-sdk/credential-providers');
  return fromIni({ profile: AWS_PROFILE });
}
