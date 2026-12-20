// Tools the family agent can decide to call (Strands Agents). Each one does real work the model can't fake:
// live weather for the kid's city, and a snooze deal that the app then enforces and the phone honours.
import { tool } from '@strands-agents/sdk';
import { z } from 'zod';
import { kidIntent } from './offline.js';

const OPEN_METEO_GEOCODE = 'https://geocoding-api.open-meteo.com/v1/search';
const OPEN_METEO_FORECAST = 'https://api.open-meteo.com/v1/forecast';
const WEATHER_TIMEOUT_MS = 2500;
const WEATHER_CACHE_MS = 15 * 60 * 1000;
export const MAX_DEAL_MINUTES = 5;
// Past this mood the family is too fed up to bargain.
const MAX_DEAL_MOOD = 2;
const WEATHER_TALK = /mausam|weather|baarish|barish|बारिश|rain|kohra|कोहरा|fog|dhund|धुंध|bahar|बाहर/i;

// WMO weather codes (https://open-meteo.com/en/docs) grouped into words a parent would use.
const CONDITIONS = [
  [[0], 'clear sky'], [[1, 2], 'partly cloudy'], [[3], 'overcast'], [[45, 48], 'fog'],
  [[51, 53, 55, 56, 57], 'drizzle'], [[61, 63, 65, 66, 67, 80, 81, 82], 'rain'], [[71, 73, 75, 77, 85, 86], 'snow'],
  [[95, 96, 99], 'thunderstorm'],
];
const conditionFor = (code) => CONDITIONS.find(([codes]) => codes.includes(code))?.[1] ?? 'unknown';

const weatherCache = new Map();

async function fetchJson(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(WEATHER_TIMEOUT_MS) });
  if (!response.ok) throw new Error(`${new URL(url).host} ${response.status}`);
  return response.json();
}

/** Current weather for a city name, cached for 15 minutes. */
export async function currentWeather(city) {
  const key = city.trim().toLowerCase();
  const cached = weatherCache.get(key);
  if (cached && Date.now() - cached.at < WEATHER_CACHE_MS) return cached.weather;
  const place = (await fetchJson(`${OPEN_METEO_GEOCODE}?count=1&name=${encodeURIComponent(city)}`)).results?.[0];
  if (!place) throw new Error(`unknown city "${city}"`);
  const params = 'current=temperature_2m,apparent_temperature,weather_code,is_day&timezone=auto';
  const { current } = await fetchJson(`${OPEN_METEO_FORECAST}?latitude=${place.latitude}&longitude=${place.longitude}&${params}`);
  const weather = {
    city: place.name,
    temperatureC: Math.round(current.temperature_2m),
    feelsLikeC: Math.round(current.apparent_temperature),
    condition: conditionFor(current.weather_code),
    daylight: Boolean(current.is_day),
  };
  weatherCache.set(key, { at: Date.now(), weather });
  return weather;
}

// The app sends local wall-clock time without a zone ("2026-12-20T06:30:00"); keep the deal in the same format.
const minutesLater = (nowIso, minutes) => new Date(new Date(`${nowIso.slice(0, 19)}Z`).getTime() + minutes * 60000).toISOString().slice(0, 19);

/**
 * The tools for one turn. `turnState` collects what the tools did, so the engine can act on it after the reply
 * (store the deal, tell the app to pause) and record it in the trace.
 */
/**
 * Which tools the model may see this turn is decided in code ("tool gating"): nothing on the opening ring or on
 * silence, the deal only while bargaining is plausible, and the weather only until it has been fetched once.
 */
export function availableTools({ profile, state, userText = '', mood = 0 }) {
  if (!userText) return [];
  const intent = kidIntent(userText);
  return [
    profile.city?.trim() && !state.weather && (intent === 'cold' || WEATHER_TALK.test(userText)) && 'get_weather',
    !state.deal && mood <= MAX_DEAL_MOOD && intent === 'snooze' && 'make_deal',
  ].filter(Boolean);
}

export function buildTools({ profile, state, nowIso, turnState, userText = '', mood = 0 }) {
  const offered = availableTools({ profile, state, userText, mood });
  // Small models tend to call tools again and again; every result says plainly that the next step is the reply.
  const DONE = 'Done. Now write your final reply as the JSON object. Do not call any tool again.';
  // Each tool runs at most once per turn: after it answers it is taken off the agent, so the next model call
  // can't loop on it (small models otherwise call the same tool three or four times).
  const timed = (name, run) => async (input, context) => {
    const startedAt = Date.now();
    try {
      context?.agent?.toolRegistry?.remove(name);
      const result = await run(input);
      turnState.toolCalls.push({ name, ms: Date.now() - startedAt, ok: true });
      return { ...result, next: DONE };
    } catch (error) {
      turnState.toolCalls.push({ name, ms: Date.now() - startedAt, ok: false });
      return { error: `not available right now (${error.message})`, next: DONE };
    }
  };

  const tools = [];
  if (offered.includes('get_weather')) {
    tools.push(tool({
      name: 'get_weather',
      description: "Live weather right now in the kid's city. Call it when cold, fog, rain or the weather comes up, " +
        'so you can use the real temperature. Once per morning is enough.',
      inputSchema: z.object({}),
      callback: timed('get_weather', async () => (turnState.weather ??= await currentWeather(profile.city))),
    }));
  }
  if (!offered.includes('make_deal')) return tools;
  tools.push(tool({
    name: 'make_deal',
    description: `Agree to give the kid a few more minutes in bed (1 to ${MAX_DEAL_MINUTES}). The app goes quiet for that ` +
      'long and wakes them again when it is over. Only one deal per morning; call it only when you really agree.',
    inputSchema: z.object({ minutes: z.number().int().min(1).max(MAX_DEAL_MINUTES) }),
    callback: timed('make_deal', async ({ minutes }) => {
      if (turnState.deal) return { refused: 'the deal is already made; do not call make_deal again' };
      const deal = { minutes, until: minutesLater(nowIso, minutes) };
      turnState.deal = deal;
      return { ok: true, ...deal };
    }),
  }));
  return tools;
}
