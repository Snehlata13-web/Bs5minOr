# Architecture

How Bs5MinuteOr is put together, in four views. The diagrams are Mermaid and render on GitHub.

1. [System overview](#1-system-overview): what runs where
2. [One conversation turn](#2-one-conversation-turn): the pipeline inside `/talk`
3. [Timing of a turn](#3-timing-of-a-turn): streaming, parallel safety check, pipelined voice
4. [Quality loop](#4-quality-loop): tests, evals and CI

**Design principle:** the code owns every rule that must hold: mood, when the alarm ends, safety, no repeats, which tools are allowed. The LLM only decides *what to say*.

## 1. System overview

```mermaid
flowchart LR
  subgraph Phone["📱 Expo app (Android + web)"]
    STT["Speech-to-text<br/>hi-IN, 1.5 s pause, 6 s silence"]
    UI["AlarmScreen<br/>ring → listen → talk → speak<br/>snooze countdown"]
    TTSPlay["Audio player<br/>Sarvam MP3 or phone voice"]
  end

  subgraph AWS["☁️ AWS (ap-southeast-2)"]
    APIGW["API Gateway HTTP API<br/>10 req/s, burst 20"]
    Lambda["λ Lambda · Node 22 · Express 5<br/>stateless, one esbuild bundle"]
    DDB[("DynamoDB<br/>mornings, excuses, reports")]
    CW["CloudWatch<br/>JSON turn logs → metrics + alarm"]
    Polly["Amazon Polly<br/>backup voice"]
  end

  subgraph External["🌐 External APIs"]
    Gemini["Google Gemini<br/>3.5 Flash-Lite → 3.1 Flash-Lite"]
    Sarvam["Sarvam AI Bulbul v4<br/>Hindi voices"]
    Meteo["Open-Meteo<br/>live weather"]
  end

  STT --> UI
  UI -- "POST /start, /talk<br/>text + state + history" --> APIGW --> Lambda
  Lambda -- "lines + audio + state + trace" --> UI
  UI --> TTSPlay
  Lambda -- "Strands Agent (stream)" --> Gemini
  Lambda -- "get_weather tool" --> Meteo
  Lambda -- "TTS per line" --> Sarvam
  Lambda -. "if Sarvam fails" .-> Polly
  Lambda <--> DDB
  Lambda --> CW
```

| Part | Where | Why it is built this way |
|---|---|---|
| Speech-to-text | On the phone (`expo-speech-recognition`) | Free, fast, works without a server round trip |
| API | API Gateway → Lambda (`serverless-http` wraps Express) | The same Express app runs locally and on Lambda; throttling caps spend |
| State | Sent by the app on every call | The server is stateless: no session store, any Lambda instance can answer |
| Brain | Strands Agents → Gemini, with fallback | Free tier, JSON schema, safety settings; Bedrock is a config switch away |
| Voice | Sarvam → Polly → phone | Natural Hindi first, and the call never goes silent |
| Memory | DynamoDB (local JSON file on a laptop) | Past excuses and lines feed the next morning's prompt |
| Observability | One JSON log line per turn → CloudWatch metric filters | Latency, first audio, cost, tokens, fallbacks and distress replies, without logging the kid's words |

## 2. One conversation turn

Everything inside one `POST /talk` (`backend/src/family.js`).

```mermaid
flowchart TD
  In(["Kid's words, or silence"]) --> Screen{"1 · Input guardrail<br/>guardrails.screenUserText"}
  Screen -- "distress" --> Help["Helpline reply<br/>Tele-MANAS 14416, alarm ends"]
  Screen -- "abuse / injection" --> Cue["Words replaced by a safe cue<br/>(raw text never reaches the model)"]
  Screen -- "ok" --> Rules
  Cue --> Rules

  Rules["2 · Rules in code<br/>intent (kidIntent) · mood (moodForTurn)<br/>alertness check (wakeStatus) · deal expiry"] --> Gate["3 · Tool gating<br/>availableTools: weather on cold, deal on bargaining"]
  Gate --> Brain

  subgraph Brain["4 · Brain (brain.js) — parallel"]
    Agent["Strands Agent · Gemini<br/>streamed JSON reply<br/>may call get_weather / make_deal"]
    Safety["Focused distress check<br/>only if soft cues hit"]
  end

  Brain --> Out{"5 · Output checks"}
  Out -- "distress verdict or kid_state" --> Help
  Out -- "model blocked its own reply" --> CheckIn["Gentle check-in<br/>'sab theek hai na?'"]
  Out -- "bad lines / repeats / invalid JSON" --> Retry["Retry once, no tools"]
  Retry --> Out
  Out -- "still nothing / timeout / quota" --> Offline["Offline family<br/>rule-based, never repeats"]
  Out -- "ok" --> Enforce["6 · enforceWakeRule<br/>alarm ends only after a correct answer"]

  Enforce --> Voice["7 · Voice<br/>Sarvam per line (started while streaming) → Polly → phone"]
  Offline --> Voice
  CheckIn --> Voice
  Help --> Voice
  Voice --> Reply(["Response: lines + audio + state<br/>pauseSeconds · report · trace"])
  Reply --> Log["Trace → CloudWatch<br/>tokens, $, first audio, tools, fallback"]
```

Rules that never depend on the model:

| Rule | Where |
|---|---|
| Silence → mood +1; every 2nd excuse in a row → +1; normal talk never raises it | `moodForTurn` |
| Mood moves at most one step per turn | `applyReply` |
| The alarm ends only after a correct alertness answer (or a real illness) | `enforceWakeRule` |
| Alertness question: today, tomorrow or a random sum, asked once | `newAlertnessCheck` |
| No line is spoken twice in a morning | `askAi` (`alreadySaid`) + offline `used` list |
| Papa or the second friend joins only at mood ≥ 4 | `allowedSpeakers`, `handoffLine` |
| One snooze deal per morning, only while bargaining at mood ≤ 2 | `availableTools`, `make_deal` |

## 3. Timing of a turn

Streaming and parallel work keep the wait short. Each line is voiced while the model is still writing the next one, and the distress check runs at the same time as the reply.

```mermaid
sequenceDiagram
  autonumber
  participant App as 📱 App
  participant API as λ family.js
  participant LLM as Gemini (Strands, streaming)
  participant Tool as Tool (weather / deal)
  participant Safe as Distress check
  participant TTS as Sarvam TTS

  App->>API: POST /talk ("mummy bahut thand hai", state, history)
  API->>API: screen input, intent, mood, tool gating
  par Reply
    API->>LLM: system prompt + history + message (tools: get_weather)
    LLM->>Tool: get_weather()
    Tool-->>LLM: 9°C, fog
    LLM-->>API: stream: {"lines":[{line 1}…
    API->>TTS: voice line 1 (starts right away)
    LLM-->>API: …{line 2}], anger, kid_state…}
    API->>TTS: voice line 2
  and Safety (only if soft cues hit)
    API->>Safe: is this distress?
    Safe-->>API: false
  end
  TTS-->>API: MP3 line 1, line 2
  API->>API: output checks, wake rule, state update, trace
  API-->>App: lines + audio + state + trace
  App->>App: play audio, then listen again
```

Measured (small live samples, see [EVALUATION.md](EVALUATION.md)): the brain takes about 1.2-2 s at p50, and Sarvam about 0.5 s per line. The first line arrives about 0.3-0.4 s before the model finishes, which is roughly the time the pipelined voice saves.

## 4. Quality loop

```mermaid
flowchart LR
  Dev["Code / prompt change<br/>bump PROMPT_VERSION"] --> Check["npm run check<br/>ESLint · 26 unit tests · offline eval"]
  Check --> Gate{"evals/thresholds.json<br/>any metric worse?"}
  Gate -- "yes" --> Fix["Fix the regression<br/>(never loosen the gate)"] --> Dev
  Gate -- "no" --> CI["GitHub Actions CI<br/>backend + app tsc/lint + cfn-lint"]
  CI --> Deploy["./scripts/deploy.sh<br/>SAM → Lambda + smoke test"]

  subgraph Offline["Offline eval (free, in CI)"]
    D1["Labelled inputs<br/>dev · holdout · blind · synthetic"]
    D2["Labelled model lines<br/>dev · blind"]
    Sim["Simulator: 1,200 mornings<br/>repeats, mood, hand-off, wake rule"]
  end

  subgraph Live["Live evals (by hand, cost quota)"]
    L1["eval-live.sh<br/>real Gemini, tools, latency, cost"]
    L2["eval-redteam.sh<br/>LLM-generated attacks"]
    L3["eval:deployed<br/>HTTPS end to end"]
    L4["calibrate-judge.js<br/>judge vs human"]
  end

  Check --> Offline
  Deploy --> L3
  L2 --> D1
  L1 --> L4
```

## Code map

```
app/src/
  screens/AlarmScreen.tsx   ring, listen, talk, speak, snooze countdown
  listener.ts               speech-to-text
  api.ts                    /start, /talk, /history client (32 s timeout)
  family.ts                 members and wake modes (family + friends)
backend/src/
  app.js / server.js / lambda.js   Express routes; local and Lambda entry points
  family.js     turn pipeline: rules, mood, wake rule, retries, trace, report
  brain.js      streamed Strands Agent turn, line parser, distress classifier, model fallback
  tools.js      get_weather, make_deal, tool gating
  personas.js   personas, family/friends circles, system prompt, reply schema, PROMPT_VERSION
  guardrails.js input screening, output filter, distress cues, check-in / helpline replies
  offline.js    rule-based family, intents, alertness checks
  voice.js      Sarvam / Polly, per-line prefetch, mood-based prosody
  store.js      DynamoDB or local JSON
backend/evals/  offline · live · deployed · redteam · calibrate-judge · datasets · results
backend/template.yaml   API Gateway, Lambda, DynamoDB, log group, metric filters, alarm
```
