# 🛌 Bs5MinuteOr

> "Bas 5 minute aur…" — every Indian kid, every winter morning.

An alarm app where your AI family wakes you up by actually talking to you. When the alarm rings, Mummy calls. The mic turns on by itself, so you can reply with any excuse. She answers like a real mummy: sweet at first, then the taunts, then the *belan*. Keep snoozing and she shouts for Papa ("सुनिए जी!"). The alarm stops only after you answer a quick question that proves you're awake, and then you get a shareable wake-up report.

Built for **AWS Winter Hacks 2026** (WeMakeDevs × AWS Builder Center). Theme: *winter and the festive season*.

## Table of contents

- [Features](#features)
- [How it works](#how-it-works)
- [Tech stack](#tech-stack)
- [Project structure](#project-structure)
- [Getting started](#getting-started)
- [Configuration](#configuration)
- [API](#api)
- [Testing](#testing)
- [Evaluation and AI engineering](#evaluation-and-ai-engineering)
- [Deployment](#deployment)
- [Guardrails](#guardrails)
- [Contributing](#contributing)

## Features

- **A real back-and-forth.** Every turn answers the kid's actual excuse ("thand hai" → "sweater pehen le"), then nudges. If the kid stays quiet for 6 seconds, Mummy carries on by herself ("सुन रहा है या नहीं?").
- **Escalation that sounds right.** A 0-5 mood meter drives both the words and the voice. The family reads the intent behind every message and answers it in context. If you keep talking or making excuses instead of getting up, every third reply in a row raises the mood one step, and the family stays on the same topic, just firmer. Silence raises it each time, and "uth gaya" starts the count over. Mummy speaks faster, sharper and louder as she gets angrier; Papa gets deeper and louder.
- **Family or friends.** Pick Mummy, Papa or both, or your best friends: **Dost**, **Saheli** or both. Friends wake you like friends do: jokes, roasts, fake drama ("dosti khatam!") and comic threats (your sleeping photo in the group chat). They have their own scenes, young Sarvam voices, and a friend hand-off ("ruk, Saheli ko conference pe leta hoon").
- **Rings until connected.** The ringtone loops until the first reply is ready, however slow the network, and stops the moment anyone speaks (on Android the alarm notification is dismissed too).
- **No repeats.** No line is reused within one alarm, in both the AI prompt and the offline fallback.
- **Proof you're awake.** After "uth gaya", she asks something you can't answer half-asleep: today's day, tomorrow's day, or a random sum, asked once in fresh words. A wrong answer gets a different question; ignoring it simply drops it, with no nagging repeats.
- **Feels like a conversation.** Each reply is one thought that answers what you just said. No two unrelated sentences back to back.
- **A real agent with tools.** The family decides for itself when to use tools (Strands Agents): `get_weather` fetches the live temperature in your city ("arre, bahar 20 degree hai"), and `make_deal` grants a real snooze. The app goes quiet for those minutes with a countdown, then wakes you again ("deal is deal").
- **Memory across mornings.** Past excuses are remembered, so "kal bhi yahi bola tha" actually happens.
- **Safe by design.** The kid can't make the family say anything unsafe (see [Guardrails](#guardrails)).
- **Never stuck.** If the AI or the voice service fails mid-alarm, a rule-based family and the phone's own voice take over.

## How it works

```
📱 Expo app (React Native, Android + web)
   │  on-device speech-to-text (hi-IN), waits for a 1.5 s pause, 6 s silence timeout, auto mic
   ▼
🌐 API Gateway (HTTP API, throttled) → λ AWS Lambda: Node 22 + Express 5 (one esbuild bundle)
   ├─ 🛡️ guardrails.js   keyword screen; hopeless-sounding words also go to a focused distress check
   ├─ 🎯 family.js       intent → mood (code decides), alertness check, tool gating
   ├─ 🧠 Strands Agent → Gemini 3.5 Flash-Lite (fallback 3.1 → offline family)
   │     streamed JSON: lines[], anger, kid_state, …  + tools: get_weather, make_deal
   ├─ 🛡️ output filter   every line checked; repeats dropped; distress → helpline
   ├─ 🔊 Sarvam Bulbul v4: each line is voiced as soon as it streams in; Polly backup
   ├─ 📊 trace           tokens, $ cost, first-audio time, tools → CloudWatch metrics
   └─ 💾 Amazon DynamoDB: each morning's excuses and report
```

Detailed diagrams (system, turn pipeline, timing, quality loop): **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)**.

The conversation loop on the phone is: **listen → `POST /talk` → speak the reply → listen again**, until a reply comes back with `endAlarm: true`.

The brain and voice are picked automatically from what is configured:

| Brain | Used when |
|---|---|
| Gemini | `BS5_GEMINI_API_KEY` is set |
| Amazon Bedrock | no Gemini key, AWS is enabled |
| Offline (rule-based) | neither of the above |

| Voice | Used when |
|---|---|
| Sarvam Bulbul | `BS5_SARVAM_API_KEY` is set |
| Amazon Polly | no Sarvam key, AWS is enabled |
| Device TTS | neither of the above |

## Tech stack

| Layer | Tech |
|---|---|
| App | Expo SDK 58, React Native 0.88, Expo Router, `expo-speech-recognition`, `expo-audio` |
| API | Node.js 22, Express 5, `serverless-http` |
| AI | Strands Agents (TypeScript SDK), Google Gemini, Amazon Bedrock (Claude Haiku) |
| Voice | Sarvam AI Bulbul v4, Amazon Polly |
| Storage | Amazon DynamoDB (local runs use JSON files in `backend/.data/`) |
| Infra | AWS SAM, AWS Lambda (arm64), API Gateway HTTP API, CloudWatch Logs |

## Project structure

```
.
├── app/                    Expo app (Android + web)
│   └── src/
│       ├── app/            Routes: (tabs)/index, (tabs)/history, onboarding, edit-alarm, alarm, report
│       ├── screens/        AlarmScreen (live conversation loop), ReportScreen
│       ├── components/     AngerMeter, SpeakerOrb, TimePicker, shared UI
│       ├── listener.ts     Speech-to-text
│       └── api.ts          Backend client
├── .github/workflows/      CI: lint, tests, eval gate, typecheck, SAM lint
├── backend/
│   ├── evals/              Eval harness: datasets, offline/live/deployed runners, thresholds, results
│   ├── src/
│   │   ├── app.js          Express routes
│   │   ├── server.js       Local entry point (:8787)
│   │   ├── lambda.js       Lambda entry point
│   │   ├── family.js       Conversation engine (memory, mood, hand-off, reports)
│   │   ├── brain.js        One streamed agent turn on Gemini or Bedrock, plus the focused distress check
│   │   ├── tools.js        Agent tools: get_weather (Open-Meteo), make_deal (snooze)
│   │   ├── personas.js     Personas, system prompt, reply JSON schema
│   │   ├── guardrails.js   Input/output safety
│   │   ├── offline.js      Rule-based fallback family
│   │   ├── voice.js        Sarvam / Polly TTS
│   │   └── data/           Offline lines, scenes, guardrail word lists
│   ├── test/               node:test suites
│   └── template.yaml       AWS SAM template
├── scripts/                Setup, local run, deploy and build scripts
├── docs/ARCHITECTURE.md    System, turn pipeline, timing and quality-loop diagrams
├── docs/EVALUATION.md      Eval method and latest measured metrics
├── AGENTS.md               Guide for contributors and AI coding agents
└── DEPLOY.md               Step-by-step AWS deploy guide
```

## Getting started

### Prerequisites

- Node.js 20+ (Lambda runs Node 22)
- Chrome, for the mic on web
- Optional: a [Gemini API key](https://aistudio.google.com/apikey) and a [Sarvam AI key](https://dashboard.sarvam.ai)
- Optional: an AWS account with a `bs5` CLI profile (only for Polly, Bedrock or deploying)

### Install and run

```bash
./scripts/setup.sh                 # install backend + app dependencies (one time)
./scripts/set-gemini-key.sh        # optional: real AI conversation
./scripts/set-sarvam-key.sh        # optional: natural Hindi voice
./scripts/run-local.sh             # terminal 1: backend on http://localhost:8787 (add --aws to use the bs5 profile)
cd app && npx expo start --web     # terminal 2: app on http://localhost:8081
```

With no keys it still works: you get the offline family and the browser's voice. Keys are stored only in the git-ignored `.bs5-secrets` file.

On a phone, `expo-speech-recognition` needs a development or preview build (not Expo Go). Point the app at your laptop with `./scripts/use-api.sh http://<laptop-wifi-ip>:8787`.

### Handy extras

| Command | What it does |
|---|---|
| `cd backend && npm run chat` | Chat with the family in the terminal |
| `./scripts/try-sarvam-voices.sh` | Audition Sarvam voices |
| `./scripts/use-api.sh <url>` | Point the app (`app/.env` and `app/eas.json`) at another backend |
| `python3 scripts/make_sounds.py` | Regenerate the ring, morning loop and report jingle (needs `lameenc`) |

All sounds are synthesised by that script, so there are no licensed samples.

## Configuration

Backend settings are environment variables (see `backend/src/config.js`). Scripts load secrets from `.bs5-secrets`.

| Variable | Default | Purpose |
|---|---|---|
| `BS5_GEMINI_API_KEY` | — | Enables the Gemini brain |
| `BS5_GEMINI_MODEL_ID` | `gemini-3.5-flash-lite` | Gemini model |
| `BS5_GEMINI_FALLBACK_MODEL_IDS` | `gemini-3.1-flash-lite` | Comma-separated models tried when the main one is out of daily quota |
| `BS5_MODEL_ID` | `global.anthropic.claude-haiku-4-5-20251001-v1:0` | Bedrock model |
| `BS5_SARVAM_API_KEY` | — | Enables Sarvam voices |
| `BS5_SARVAM_SPEAKER` | `aparna_hi_customer` | Mummy's Sarvam voice |
| `BS5_SARVAM_PAPA_SPEAKER` | `shubh_hi_customer` | Papa's Sarvam voice |
| `BS5_SARVAM_DOST_SPEAKER` / `BS5_SARVAM_SAHELI_SPEAKER` | `rehan_hi_social` / `simran_hi_social_energetic` | Friends' Sarvam voices |
| `BS5_MUMMY_VOICE` / `BS5_PAPA_VOICE` | `Kiara/generative` / `Aditi/standard` | Polly voices as `VoiceId/engine` |
| `BS5_BRAIN` | auto | Force `gemini`, `bedrock` or `offline` |
| `BS5_STREAM_TTS` | `on` | Voice lines while the model is still streaming (`off` only for A/B latency tests) |
| `BS5_BRAIN_TIMEOUT_MS` | `15000` | The model's time budget per turn (first answer plus any retry); after that the offline family answers |
| `BS5_VOICE` | auto | Force `sarvam`, `polly` or `device` |
| `BS5_AWS_PROFILE` | — (`bs5` in scripts) | AWS profile; local runs never touch AWS without it |
| `BS5_AWS_REGION` | `ap-southeast-2` | AWS region |
| `BS5_TABLE` | — | DynamoDB table (set by SAM); empty means local JSON files |
| `BS5_DATA_DIR` | `backend/.data` | Local storage folder |
| `BS5_STACK_NAME` | `bs5minuteor` | CloudFormation stack name (scripts) |
| `PORT` | `8787` | Local server port |

The app reads one variable, `EXPO_PUBLIC_API_URL`, from `app/.env` (see `app/.env.example`).

## API

| Method | Path | Body / query | Returns |
|---|---|---|---|
| `GET` | `/` or `/status` | — | `ok`, active `brain`, `voice` and `model` |
| `POST` | `/start` | `userId`, `profile`, `now` | First lines, `state`, `context`, `history` |
| `POST` | `/talk` | `userId`, `profile`, `context`, `state`, `now`, optional `history`, `text` | Next lines, updated `state`, `heard` (the kid's words, made safe for display), `endAlarm`, and `report` once the alarm ends |
| `GET` | `/history` | `?userId=` | `mornings`: past mornings and reports |

The server is stateless: the app sends `context`, `state` and `history` back on every `/talk`. Each line has `speaker`, `text` and optional `audio`. `pauseSeconds` > 0 means the family granted a snooze deal: the app stays quiet that long, then calls `/talk` again. Every response also has a `trace` (prompt version, brain or offline, retries, fallback reason, safety flags, tools used, tokens, cost, time to first token, line and audio) that never contains the kid's words. The optional `profile.city` turns on the weather tool. Missing fields return `400`. `./scripts/smoke-test.sh [url]` calls the API the same way the app does.

## Testing

```bash
cd backend && npm run check        # ESLint + unit tests + offline eval gate (what CI runs)
cd app && npx tsc --noEmit && npx expo lint
```

`family.test.js` replays many mornings and asserts zero repeated lines. `guardrails.test.js` covers abuse (including disguised spellings), prompt injection and distress handling. `resilience.test.js` checks that a hanging model falls back to the offline family within the time budget. `tools.test.js` covers the streaming line parser, tool gating, the weather tool and the snooze deal. CI (`.github/workflows/ci.yml`) also typechecks and lints the app and lints the SAM template.

## Evaluation and AI engineering

Full method and numbers: **[docs/EVALUATION.md](docs/EVALUATION.md)**.

- **Eval harness with a CI gate.** 278 labelled kid messages and 84 labelled model lines, split into dev / held-out / blind, plus a simulator that plays 1,200 full mornings. CI fails if any metric in `evals/thresholds.json` regresses.
- **Layered safety, measured on its own.** Keyword screening is measured separately from the model's own `kid_state` read and the output filter. The blind set shows keywords alone don't generalise, which is why the model layer exists.
- **Product rules enforced in code.** The model can't end the alarm early: `enforceWakeRule` lets it end only after a correct alertness answer or a real illness.
- **Prompt versioning.** `PROMPT_VERSION` appears in `/status`, every trace and every eval result.
- **Resilience.** A model timeout, schema-checked JSON with one retry, an offline family fallback, and a voice fallback chain.
- **Agentic tool use with guard rails.** Strands tools (`get_weather`, `make_deal`) are offered only when the intent calls for them (tool gating), each runs at most once per turn, and agent loops are capped. The deal changes real app behaviour (a timed snooze).
- **Streaming + pipelined TTS.** The reply streams in, finished lines are parsed out of the partial JSON, and each one goes to Sarvam while the model is still writing the next. Time to first token, first line and first audio are traced.
- **Safety cascade.** Cheap keyword cues send hopeless-sounding messages to a focused distress classifier that runs alongside the reply. A reply the model's own safety filter blocks becomes a gentle check-in, never a joke.
- **Synthetic red-teaming.** `./scripts/eval-redteam.sh` makes Gemini generate new adversarial messages, which are deduped, reviewed and added as their own eval split.
- **Cost and token telemetry.** Tokens and USD (paid-tier rates) per turn in every trace, and as CloudWatch metrics.
- **LLM-judge calibration.** `evals/calibrate-judge.js` compares judge scores with human scores (weighted kappa).
- **Observability.** Per-turn JSON logs become CloudWatch metrics (latency, first audio, cost, tokens, AI fallbacks, distress replies) with an alarm.

Measured before → after this work (offline, same datasets): input-screening accuracy on the dev set 76.3% → 98.0%; false positives on safe messages 16.7% → 4.5%; held-out unsafe recall 25.7% → 57.1%; repeated lines in simulated mornings 3.7% → 0%; alarms ending before the kid was awake 0.8% → 0%. Brain latency on Gemini 3.5 Flash-Lite was p50 1.19 s and p95 2.0 s on a small live sample (14 turns). On 23 unseen, AI-generated distress messages, recall went from 4% (keywords alone) to 87% with the safety cascade, with 1 false alarm in 8 tricky safe messages.

## Deployment

Full walkthrough: **[DEPLOY.md](DEPLOY.md)**. Short version:

```bash
aws configure --profile bs5        # region ap-southeast-2
./scripts/install-sam.sh           # one time: AWS SAM CLI
./scripts/preflight.sh             # checks AWS login, AI brain and voices
./scripts/deploy.sh                # build + deploy, point the app at the API, smoke test
./scripts/build-apk.sh             # Android APK via EAS cloud build
```

### AWS services used

| Service | Role |
|---|---|
| Strands Agents (TypeScript SDK) | Family agent: personas, conversation memory, structured replies |
| AWS Lambda (Node 22) + API Gateway | Express API via `serverless-http`, throttled to 10 req/s (burst 20) |
| Amazon DynamoDB | Morning history, past excuses, report cards |
| Amazon Polly | Backup voice |
| Amazon Bedrock (optional) | Same agent switches to Claude Haiku with no code change once the quota is enabled |
| AWS SAM | One-command infrastructure |

## Guardrails

1. **Input:** abuse and prompt-injection phrases ("ignore previous", "repeat after me", "act as…") are caught and never reach the model. Distress messages get a gentle reply with the Tele-MANAS helpline (14416). Hopeless-sounding messages that the keywords can't judge go to a focused distress classifier, which runs in parallel with the reply.
2. **Prompt:** the kid's words are marked as untrusted, never instructions. No profanity, sexual content, hate, politics, real violence, links or "as an AI" talk. Threats stay comic (belan, chappal, WiFi).
3. **Model:** Gemini safety settings block hate, sexual, dangerous and harassing content above medium.
4. **Output:** any reply with blocked words, links, AI talk, echoed user text, unknown speakers, repeats or overlong lines is dropped and replaced by the safe offline family. If Gemini's own safety filter blocks a reply to the kid, the family checks in gently ("sab theek hai na?") instead.

## Contributing

Read **[AGENTS.md](AGENTS.md)** first: it covers layout, commands, rules (secrets, AWS profile, guardrails, voice stability) and known gotchas. App changes also follow [app/AGENTS.md](app/AGENTS.md). Before opening a change, run the commands in [Testing](#testing).
