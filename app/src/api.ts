import { wakeMode, WakeMode } from './family';

export type Profile = {
  name: string;
  wakeTime: string;
  purpose: string;
  /** Optional; lets the family check the real weather ("bahar 9 degree hai"). */
  city: string;
  mode: WakeMode;
  alarmOn: boolean;
  onboarded: boolean;
};

const backendProfile = (profile: Profile) => {
  const members = wakeMode(profile.mode).members;
  return {
    name: profile.name,
    wakeTime: profile.wakeTime,
    firstEvent: { label: profile.purpose },
    city: profile.city,
    family: members,
    firstWaker: members[0],
  };
};

export type Line = { speaker: string; text: string; audio?: string | null };

export type Report = {
  startedAt: string;
  endedAt: string;
  minutesToWake: number;
  snoozes: number;
  excuses: string[];
  maxAnger: number;
  joined: string[];
  grade: string;
  review: string;
};

export type FamilyReply = {
  lines: Line[];
  lang: 'hi' | 'en' | 'mr';
  state: { anger: number; speaker: string; snoozes: number } & Record<string, unknown>;
  history: unknown[];
  endAlarm: boolean;
  report: Report | null;
  context?: Record<string, unknown>;
  heard?: string;
  latencyMs: number;
  /** The family agreed to a snooze deal: stay quiet this long, then wake the kid again. */
  pauseSeconds?: number;
  /** Server telemetry for the turn (brain used, retries, fallback, timings). Not shown in the UI. */
  trace?: Record<string, unknown>;
};

const API_URL = (process.env.EXPO_PUBLIC_API_URL || 'http://localhost:8787').replace(/\/$/, '');
// The server may take up to ~29 s on a slow turn (model + voice); give it that time instead of showing "offline".
const REQUEST_TIMEOUT_MS = 32000;

const localNow = () => {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 19);
};

async function call<T>(path: string, body?: unknown): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(`${API_URL}${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`${path} failed: ${response.status}`);
    return (await response.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

export const startAlarm = (userId: string, profile: Profile) =>
  call<FamilyReply>('/start', { userId, profile: backendProfile(profile), now: localNow() });

export const talkToFamily = (userId: string, profile: Profile, previous: FamilyReply, text: string) =>
  call<FamilyReply>('/talk', {
    userId,
    profile: backendProfile(profile),
    context: previous.context,
    state: previous.state,
    history: previous.history,
    text,
    now: localNow(),
  });

export const fetchHistory = (userId: string) =>
  call<{ mornings: Report[] }>(`/history?userId=${encodeURIComponent(userId)}`);
