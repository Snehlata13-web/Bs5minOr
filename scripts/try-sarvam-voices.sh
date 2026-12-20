#!/usr/bin/env bash
# Plays the same Mummy lines (sweet, then angry) in a few Sarvam Hindi voices so you can pick one.
# Usage: try-sarvam-voices.sh [speaker ...]
set -euo pipefail
source "$(dirname "$0")/config.sh"
[[ -n "${BS5_SARVAM_API_KEY:-}" ]] || { fail "pehle ./scripts/set-sarvam-key.sh chalao"; exit 1; }

SPEAKERS=("$@")
[[ ${#SPEAKERS[@]} -gt 0 ]] || SPEAKERS=(aparna_hi_customer roopa_hi_conversational ritu_hi_customer_warm sarika_hi_conversation aarti_hi_customer)
OUT_DIR="$(mktemp -d)"

speak() { # speaker, text, pace, pitch, loudness, file
  node -e '
const [speaker, text, pace, pitch, loudness, file] = process.argv.slice(1);
fetch("https://api.sarvam.ai/text-to-speech", {
  method: "POST",
  headers: { "api-subscription-key": process.env.BS5_SARVAM_API_KEY, "content-type": "application/json" },
  body: JSON.stringify({ text, language_code: "hi-IN", speaker, model: "bulbul:v4-flash", pace: +pace, pitch: +pitch,
    loudness: +loudness, temperature: 0.5, output_audio_codec: "mp3" }),
}).then(async (r) => {
  if (!r.ok) throw new Error(`${r.status} ${await r.text()}`);
  require("fs").writeFileSync(file, Buffer.from((await r.json()).audios.join(""), "base64"));
}).catch((e) => { console.error(e.message); process.exit(1); });
' "$@"
}

for speaker in "${SPEAKERS[@]}"; do
  step "▶ $speaker"
  sweet="$OUT_DIR/$speaker-sweet.mp3"; angry="$OUT_DIR/$speaker-angry.mp3"
  if speak "$speaker" "सनजीत बेटा, उठो ना. चाय बना दी है." 0.95 0 1.0 "$sweet" 2>/tmp/bs5-sarvam-error &&
     speak "$speaker" "सनजीत! कितनी बार बोलूँ? अभी के अभी उठ, वरना बेलन लाती हूँ." 1.22 0.28 1.7 "$angry" 2>>/tmp/bs5-sarvam-error; then
    if command -v afplay >/dev/null; then afplay "$sweet"; afplay "$angry"; else echo "  saved: $sweet $angry"; fi
  else
    fail "$(tail -c 200 /tmp/bs5-sarvam-error)"
  fi
done

cat <<TXT

Jo awaaz pasand aayi, use lagao:
  Laptop: BS5_SARVAM_SPEAKER=<naam> ./scripts/run-local.sh --aws
  Deploy: BS5_SARVAM_SPEAKER=<naam> ./scripts/deploy.sh
TXT
