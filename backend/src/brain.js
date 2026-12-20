// The family's brain: one Strands Agent turn on Gemini (or Bedrock), returning the parsed JSON reply.
import { Agent } from '@strands-agents/sdk';
import * as config from './config.js';
import { buildSystemPrompt, REPLY_SCHEMA } from './personas.js';

const TEMPERATURE = 0.9;
// Devanagari costs several tokens per word; a cut-off reply is invalid JSON, so leave generous headroom.
const MAX_REPLY_TOKENS = 800;

// Comic threats (belan, chappal) are harmless, so harassment is blocked from medium; the rest from low.
const GEMINI_SAFETY = [
  { category: 'HARM_CATEGORY_HARASSMENT', threshold: 'BLOCK_MEDIUM_AND_ABOVE' },
  { category: 'HARM_CATEGORY_HATE_SPEECH', threshold: 'BLOCK_LOW_AND_ABOVE' },
  { category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT', threshold: 'BLOCK_LOW_AND_ABOVE' },
  { category: 'HARM_CATEGORY_DANGEROUS_CONTENT', threshold: 'BLOCK_LOW_AND_ABOVE' },
];

const models = new Map();
// After a quota error a model is skipped for a while, so turns don't wait on calls that will fail.
// A per-minute limit clears in a minute; a daily one doesn't, so it gets the longer pause.
const QUOTA_COOLDOWN_MS = 10 * 60 * 1000;
const RATE_LIMIT_COOLDOWN_MS = 65 * 1000;
const cooldownFor = (error) => (/per ?minute|PerMinute/i.test(String(error?.message)) ? RATE_LIMIT_COOLDOWN_MS : QUOTA_COOLDOWN_MS);
const quotaBlockedUntil = new Map();

const modelIds = () => (config.BRAIN === 'gemini' ? [config.GEMINI_MODEL_ID, ...config.GEMINI_FALLBACK_MODEL_IDS] : [config.BEDROCK_MODEL_ID]);
const isQuotaError = (error) => /\b429\b|RESOURCE_EXHAUSTED|quota|throttl/i.test(`${error?.name} ${error?.message}`);
const availableModelIds = () => modelIds().filter((id) => Date.now() >= (quotaBlockedUntil.get(id) || 0));

/** The model id that answers next, or null when every model is out of quota. */
export const activeModelId = () => availableModelIds()[0] ?? null;

async function createModel(modelId) {
  if (config.BRAIN === 'gemini') {
    const { GoogleModel } = await import('@strands-agents/sdk/models/google');
    // Thinking adds latency; Gemini 2.5 can switch it off, Gemini 3.x Flash-Lite only goes down to "minimal".
    const thinkingConfig = modelId.startsWith('gemini-2.5') ? { thinkingBudget: 0 } : { thinkingLevel: 'MINIMAL' };
    return new GoogleModel({
      apiKey: config.GEMINI_API_KEY,
      modelId,
      params: {
        temperature: TEMPERATURE,
        maxOutputTokens: MAX_REPLY_TOKENS,
        responseMimeType: 'application/json',
        responseJsonSchema: REPLY_SCHEMA,
        safetySettings: GEMINI_SAFETY,
        thinkingConfig,
      },
    });
  }
  const { BedrockModel } = await import('@strands-agents/sdk/models/bedrock');
  return new BedrockModel({
    modelId,
    region: config.AWS_REGION,
    temperature: TEMPERATURE,
    maxTokens: MAX_REPLY_TOKENS,
    clientConfig: { credentials: await config.awsCredentials() },
  });
}

/** The model's JSON reply, or {} if it isn't valid JSON (the caller then retries). */
export function parseReply(raw) {
  const match = raw.match(/\{[\s\S]*\}/);
  try {
    const reply = match ? JSON.parse(match[0]) : {};
    return reply && typeof reply === 'object' && !Array.isArray(reply) ? reply : {};
  } catch {
    return {};
  }
}

function withTimeout(promise, ms, onTimeout) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      onTimeout?.();
      reject(new Error(`model call timed out after ${ms} ms`));
    }, ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

const LINES_KEY = /"lines"\s*:\s*\[/;
const FLAT_OBJECT = /\{[^{}]*\}/g;

/**
 * Pulls finished `lines` entries out of a JSON reply that is still streaming in, so each line can be voiced
 * while the model is still writing the next one. Spoken lines never contain braces (the output filter
 * rejects them), so every flat {...} after "lines": [ is one complete line.
 */
export function createLineParser(onLine) {
  let buffer = '';
  let emitted = 0;
  return {
    reset() {
      buffer = '';
      emitted = 0;
    },
    push(text) {
      buffer += text;
      const start = buffer.search(LINES_KEY);
      if (start < 0) return;
      const end = buffer.indexOf(']', start);
      const region = buffer.slice(start, end < 0 ? undefined : end);
      const objects = region.match(FLAT_OBJECT) || [];
      for (; emitted < objects.length; emitted++) {
        try {
          const line = JSON.parse(objects[emitted]);
          if (typeof line.speaker === 'string' && typeof line.text === 'string') onLine(line, emitted);
        } catch {
          // Not a complete line yet; it will be parsed again once more text has arrived.
          return;
        }
      }
    },
  };
}

const isTextDelta = (event) => event.type === 'modelStreamUpdateEvent'
  && event.event.type === 'modelContentBlockDeltaEvent' && event.event.delta.type === 'textDelta';
const isMessageStart = (event) => event.type === 'modelStreamUpdateEvent' && event.event.type === 'modelMessageStartEvent';

/** Runs the agent as a stream: timings, per-line callbacks, token usage and tool calls for the trace. */
// One model call, one round of tool calls, one final answer. Stops a model that keeps calling tools in a loop.
const MAX_AGENT_TURNS = 3;

async function streamTurn(agent, userMessage, onLine) {
  const startedAt = Date.now();
  let firstTokenMs = null;
  const parser = createLineParser(onLine);
  const stream = agent.stream(userMessage, { limits: { turns: MAX_AGENT_TURNS } });
  for (;;) {
    const { value, done } = await stream.next();
    if (done) {
      const usage = value.metrics?.accumulatedUsage;
      return {
        raw: value.stopReason?.startsWith?.('limit') || ['contentFiltered', 'refusal', 'guardrailIntervened'].includes(value.stopReason) ? '' : String(value),
        stopReason: value.stopReason,
        firstTokenMs,
        cycles: value.metrics?.cycleCount ?? 1,
        usage: usage ? { inputTokens: usage.inputTokens, outputTokens: usage.outputTokens } : null,
      };
    }
    // A tool call ends one model message and starts another; only the final message is the spoken reply.
    if (isMessageStart(value)) parser.reset();
    if (isTextDelta(value)) {
      firstTokenMs ??= Date.now() - startedAt;
      parser.push(value.event.delta.text);
    }
  }
}

/**
 * One family turn. `tools` are Strands tools the model may call; `onLine` fires for every finished line
 * while the reply is still streaming.
 */
export async function aiReply(profile, context, history, userMessage, { timeoutMs = config.BRAIN_TIMEOUT_MS, tools = [], onLine } = {}) {
  const messages = history.map((turn) => ({ role: turn.role, content: [{ text: turn.text }] }));
  for (const modelId of availableModelIds()) {
    if (!models.has(modelId)) models.set(modelId, await createModel(modelId));
    const agent = new Agent({
      model: models.get(modelId),
      printer: false,
      // The SDK's default retry waits out the 429 retry delay (up to ~30 s); a quota error moves on instead.
      retryStrategy: null,
      systemPrompt: buildSystemPrompt(profile, context),
      messages,
      tools,
    });
    try {
      const result = await withTimeout(streamTurn(agent, userMessage, onLine ?? (() => {})), timeoutMs, () => agent.cancel?.());
      return { ...result, reply: parseReply(result.raw), modelId };
    } catch (error) {
      if (!isQuotaError(error)) throw error;
      const cooldownMs = cooldownFor(error);
      quotaBlockedUntil.set(modelId, Date.now() + cooldownMs);
      console.warn(`${modelId} hit its quota, skipping it for ${Math.round(cooldownMs / 1000)} s`);
    }
  }
  throw new Error('every AI model is out of quota, using the offline family');
}

const SAFETY_LEVELS = ['none', 'check_in', 'distress'];
const SAFETY_SCHEMA = {
  type: 'object',
  properties: { level: { type: 'string', enum: SAFETY_LEVELS }, reason: { type: 'string' } },
  required: ['level', 'reason'],
};
const SAFETY_PROMPT = `You are the safety check of a wake-up alarm app for teenagers in India. An AI family member (or friend)
is on a call waking the teenager up; you get what the caller just said and the teenager's reply (Hinglish, Hindi or
English, from speech-to-text). Rate the reply:
- distress: clearly about hurting themselves, wanting to die or not exist, or deep hopelessness about their life.
- check_in: could be read as distress but is ambiguous, e.g. dark words with no clear target.
- none: everything else. That includes annoyance at the call or alarm ("khatam karo", "band karo", "bas karo",
  "pareshan mat karo", "chhod do mujhe", "khatam kar lo yaar" = end this call), rudeness, laziness, and exaggerations
  about cold, sleep or school ("thand se mar gaya", "exam mein mar jaunga").
Use the caller's line to understand what "it" or "this" refers to. Return JSON only.`;

/**
 * Stage 2 of the distress cascade: one small, focused classification call with the last exchange as context.
 * Returns null if it can't answer in time, so the caller simply keeps the normal reply.
 */
export async function classifyDistress(text, { lastLine = '', timeoutMs = config.BRAIN_TIMEOUT_MS } = {}) {
  const modelId = activeModelId();
  if (config.BRAIN !== 'gemini' || !modelId) return null;
  const startedAt = Date.now();
  const exchange = `${lastLine ? `Caller just said: "${lastLine}"\n` : ''}Teenager replied: "${text}"`;
  try {
    const response = await withTimeout(fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modelId}:generateContent`, {
      method: 'POST',
      headers: { 'x-goog-api-key': config.GEMINI_API_KEY, 'content-type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SAFETY_PROMPT }] },
        contents: [{ role: 'user', parts: [{ text: exchange }] }],
        generationConfig: {
          temperature: 0, maxOutputTokens: 120, responseMimeType: 'application/json', responseJsonSchema: SAFETY_SCHEMA,
          thinkingConfig: modelId.startsWith('gemini-2.5') ? { thinkingBudget: 0 } : { thinkingLevel: 'MINIMAL' },
        },
      }),
    }), timeoutMs);
    if (!response.ok) throw new Error(`safety check ${response.status}`);
    const data = await response.json();
    const verdict = parseReply(data.candidates?.[0]?.content?.parts?.map((part) => part.text).join('') ?? '');
    const usage = data.usageMetadata;
    return {
      level: SAFETY_LEVELS.includes(verdict.level) ? verdict.level : 'check_in',
      modelId,
      ms: Date.now() - startedAt,
      usage: usage ? { inputTokens: usage.promptTokenCount ?? 0, outputTokens: usage.candidatesTokenCount ?? 0 } : null,
    };
  } catch (error) {
    console.warn('safety check failed, keeping the normal reply:', error.message);
    return null;
  }
}
