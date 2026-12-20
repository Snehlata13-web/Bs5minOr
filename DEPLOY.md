# 🚀 Deploying Bs5MinuteOr

This guide takes you from a fresh AWS account to an Android APK talking to your own API. It takes about 15 minutes. You only add keys and run scripts; everything else is automated.

**What gets deployed:** an Express API on **AWS Lambda + API Gateway**, a **DynamoDB** table and CloudWatch logs, in Sydney (`ap-southeast-2`). The family's brain is **Gemini** (`gemini-3.5-flash-lite`) through **Strands Agents**, and the voice is **Sarvam AI Bulbul v4** with **Amazon Polly** as backup.

Run every command from the project root. If you got the project as a zip, run `./scripts/setup.sh` once first.

## Contents

1. [AWS credentials](#1-aws-credentials)
2. [Gemini API key](#2-gemini-api-key)
3. [Sarvam API key](#3-sarvam-api-key)
4. [SAM CLI](#4-sam-cli)
5. [Preflight check](#5-preflight-check)
6. [Deploy](#6-deploy)
7. [Android APK](#7-android-apk)
- [Useful commands](#useful-commands) · [Cost](#cost) · [Tear down](#tear-down) · [Troubleshooting](#troubleshooting)

## 1. AWS credentials

1. AWS Console → **IAM** → **Users** → **Create user**, name it `bs5-deployer`.
2. **Attach policies directly** → `AdministratorAccess` (fine for a personal hackathon account).
3. Open the user → **Security credentials** → **Create access key** → *Command Line Interface (CLI)*.
4. Configure a dedicated profile:
   ```bash
   aws configure --profile bs5
   ```
   Region: `ap-southeast-2`, output: `json`.

The keys stay in `~/.aws/credentials`, never in the project. The scripts only ever use the `bs5` profile.

> New AWS "projects" accounts created from India can only create resources in `ap-southeast-2`. Other regions fail with `AccessDenied`.

## 2. Gemini API key

New AWS accounts have a Bedrock quota of 0 tokens/min until AWS Support raises it ([docs](https://docs.aws.amazon.com/bedrock/latest/userguide/quotas.html)), so Gemini is the default brain.

1. Create a key at <https://aistudio.google.com/apikey>.
2. Save it:
   ```bash
   ./scripts/set-gemini-key.sh
   ```
   The input is hidden. The key is stored only in the git-ignored `.bs5-secrets` file. Never share it.

**Switching to Bedrock later:** once your quota is raised, remove `BS5_GEMINI_API_KEY` from `.bs5-secrets` and run `./scripts/deploy.sh` again. The same agent switches to Bedrock with no code change.

## 3. Sarvam API key

1. Log in at <https://dashboard.sarvam.ai> (new accounts get free credits) → **API Keys** → copy a key.
2. Save it:
   ```bash
   ./scripts/set-sarvam-key.sh
   ```
3. Optional: audition voices (each plays calm, then angry):
   ```bash
   ./scripts/try-sarvam-voices.sh
   ```
   Defaults are Sarvam's top Hindi picks: Mummy `aparna_hi_customer`, Papa `shubh_hi_customer`. To change them, set `BS5_SARVAM_SPEAKER` (Mummy) or `BS5_SARVAM_PAPA_SPEAKER` (Papa) before deploying.

Friends (Dost, Saheli) use young Sarvam voices: `rehan_hi_social` and `simran_hi_social_energetic`. You can change them with `BS5_SARVAM_DOST_SPEAKER` and `BS5_SARVAM_SAHELI_SPEAKER`, and audition them with `./scripts/try-sarvam-voices.sh rehan_hi_social vaibhav_hi_social simran_hi_social_energetic suhani_hi_social`.

As the mood rises the voice gets faster, higher and louder in small steps. If Sarvam fails, Polly takes over.

## 4. SAM CLI

One time only:
```bash
./scripts/install-sam.sh
```

## 5. Preflight check

```bash
./scripts/preflight.sh
```
Read-only. Checks the AWS login, the brain (Gemini, or Bedrock if there is no Gemini key), Sarvam and Polly. Everything should show ✔.

## 6. Deploy

```bash
./scripts/deploy.sh
```
This:
- bundles the backend into one file with esbuild (no Docker needed);
- creates or updates the stack: Lambda, HTTP API (throttled to 10 req/s, burst 20), DynamoDB and logs;
- passes your keys to Lambda as `NoEcho` parameters;
- writes the API URL into `app/.env` and `app/eas.json`;
- runs `./scripts/smoke-test.sh`, which starts an alarm and sends one excuse. You should see the family's lines marked `🔊 voice`.

## 7. Android APK

1. Create a free account at <https://expo.dev>.
2. Build:
   ```bash
   ./scripts/build-apk.sh
   ```
   The first run asks you to log in to Expo and create the project; answer yes. The build runs in the cloud (about 10-15 minutes).
3. Open the link or QR code on an Android phone, install the APK, and allow microphone and notification permissions.

## Useful commands

| Task | Command |
|---|---|
| Local backend: Gemini + Sarvam from `.bs5-secrets`, no AWS | `./scripts/run-local.sh` |
| Local backend that also uses the `bs5` profile (Polly backup, Bedrock) | `./scripts/run-local.sh --aws` |
| Point the app at another backend | `./scripts/use-api.sh <url>` |
| Test the deployed API | `./scripts/smoke-test.sh [url]` |
| Live logs | `cd backend && sam logs --stack-name bs5minuteor --profile bs5 --region ap-southeast-2 --tail` |
| Chat with the family in the terminal | `cd backend && npm run chat` |
| Backend tests | `cd backend && npm test` |

## Cost

| Item | Estimate |
|---|---|
| Gemini 3.5 Flash-Lite | ₹0 within the free tier |
| Sarvam Bulbul | covered by free credits for a hackathon |
| Polly (backup), per line | ~₹0.1 |
| Lambda, API Gateway, DynamoDB | within the free tier |
| **One full morning (~8 turns)** | **~₹2-3 at most** |

The API throttle caps spend if someone spams the public endpoint.

## Tear down

> ⚠️ This deletes the stack **and all DynamoDB data** (history and report cards). It cannot be undone.

```bash
cd backend && sam delete --stack-name bs5minuteor --profile bs5 --region ap-southeast-2
```

## Troubleshooting

| Problem | Fix |
|---|---|
| `profile 'bs5' could not be found` | Redo [step 1](#1-aws-credentials). |
| `AccessDenied` / "Operation not allowed" on deploy | Use region `ap-southeast-2` (see the note in step 1). |
| Preflight: Gemini ✘ | Create a new key in AI Studio and rerun `./scripts/set-gemini-key.sh`. |
| Preflight: Bedrock ✘ "Operation not allowed" | Expected on new accounts. Use a Gemini key, or ask AWS Support to raise the quota. |
| App shows "📵 network gaya" | Check the URL in `app/.env`. For a local backend, the phone and laptop must be on the same Wi-Fi; rerun `./scripts/use-api.sh` if the laptop IP changed. |
| Mummy sounds robotic | Sarvam and Polly both failed, so the phone's voice is playing. Run `./scripts/smoke-test.sh`: lines should show `🔊 voice`, not `🔇 no audio`. Check your Sarvam key and the logs. |
