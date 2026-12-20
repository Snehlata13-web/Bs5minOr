#!/usr/bin/env bash
# Calls the deployed API like the app does: status, start an alarm, one reply. Usage: smoke-test.sh [api-url]
set -euo pipefail
source "$(dirname "$0")/config.sh"

API_URL="${1:-$(grep -E '^EXPO_PUBLIC_API_URL=' "$APP_DIR/.env" | cut -d= -f2-)}"
API_URL="${API_URL%/}"
NOW="$(date +%Y-%m-%dT%H:%M:%S)"
PROFILE='{"name":"Tester","wakeTime":"06:30","firstEvent":{"label":"gym"},"family":["mummy","papa"],"firstWaker":"mummy"}'

step "Smoke test: $API_URL"
curl -fsS "$API_URL/status" && echo

started=$(curl -fsS -X POST "$API_URL/start" -H 'content-type: application/json' \
  -d "{\"userId\":\"smoke-test\",\"profile\":$PROFILE,\"now\":\"$NOW\"}")

node -e '
const [started, apiUrl, profile, now] = process.argv.slice(1);
const show = (label, reply) => {
  for (const line of reply.lines) console.log(`  ${label} ${line.speaker.padEnd(6)}> ${line.text}   [${line.audio ? "🔊 voice" : "🔇 no audio"}]`);
  console.log(`     mood ${reply.state.anger}/5 | ${reply.latencyMs} ms on server`);
};
const first = JSON.parse(started);
show("start", first);
fetch(`${apiUrl}/talk`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ userId: "smoke-test", profile: JSON.parse(profile), context: first.context, state: first.state,
    history: first.history, text: "mummy bas 5 minute aur, bahut thand hai", now }),
}).then((r) => r.json()).then((reply) => show("talk ", reply));
' "$started" "$API_URL" "$PROFILE" "$NOW"
ok "API zinda hai"
