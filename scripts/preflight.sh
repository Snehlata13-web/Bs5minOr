#!/usr/bin/env bash
# Checks that the AWS profile can call STS, Bedrock and Polly before deploying. Read-only and cheap.
set -uo pipefail
source "$(dirname "$0")/config.sh"

problems=0

step "1/3 AWS login (profile: $AWS_PROFILE_NAME, region: $AWS_REGION_NAME)"
if identity=$(aws_cli sts get-caller-identity --query Arn --output text 2>&1); then
  ok "logged in as $identity"
else
  fail "profile '$AWS_PROFILE_NAME' kaam nahi kar raha: $identity"
  echo "     -> chalao: aws configure --profile $AWS_PROFILE_NAME   (region: $AWS_REGION_NAME)"
  exit 1
fi

step "2/3 AI brain (Mummy ka dimaag)"
if [[ -n "${BS5_GEMINI_API_KEY:-}" ]]; then
  # The free-tier daily quota is per model; the backend moves on to the fallback models when one is used up.
  working_model="" quota_out=() other_error=""
  fallback_models=${BS5_GEMINI_FALLBACK_MODEL_IDS:-gemini-3.1-flash-lite}
  for model in "$GEMINI_MODEL_ID" ${fallback_models//,/ }; do
    code=$(curl -sS -o /tmp/bs5-gemini-error -w '%{http_code}' --max-time 15 \
      "https://generativelanguage.googleapis.com/v1beta/models/$model:generateContent" \
      -H "x-goog-api-key: $BS5_GEMINI_API_KEY" -H 'content-type: application/json' \
      -d '{"contents":[{"parts":[{"text":"Say hi"}]}],"generationConfig":{"maxOutputTokens":5}}' 2>&1)
    if [[ "$code" == "200" ]]; then working_model=$model; break; fi
    if [[ "$code" == "429" ]]; then quota_out+=("$model"); else other_error="$code $(head -c 200 /tmp/bs5-gemini-error)"; fi
  done
  if [[ -n "$working_model" ]]; then
    ok "Gemini chal raha hai ($working_model). Bedrock ki zaroorat nahi."
    (( ${#quota_out[@]} )) && echo "     (${quota_out[*]} ka aaj ka quota khatam, backend apne aap $working_model use karega)"
  elif (( ${#quota_out[@]} )) && [[ -z "$other_error" ]]; then
    echo "  ⚠️  Gemini key theek hai, par aaj ka free quota khatam (${quota_out[*]}). Tab tak offline family bolegi."
  else
    fail "Gemini key kaam nahi kar rahi: $other_error"
    echo "     -> https://aistudio.google.com/apikey se nayi key banao, phir: ./scripts/set-gemini-key.sh"
    problems=$((problems + 1))
  fi
else
  chosen=""
  for model in "${MODEL_CANDIDATES[@]}"; do
    if aws_cli bedrock-runtime converse --model-id "$model" \
        --messages '[{"role":"user","content":[{"text":"Say hi"}]}]' \
        --inference-config maxTokens=5 >/dev/null 2>/tmp/bs5-bedrock-error; then
      chosen="$model"
      ok "Bedrock model chal raha hai: $model"
      break
    fi
    echo "     - $model: $(head -c 160 /tmp/bs5-bedrock-error | tr '\n' ' ')"
  done
  if [[ -n "$chosen" ]]; then
    echo "$chosen" > "$MODEL_FILE"
  else
    fail "Bedrock ka koi model call nahi hua"
    echo "     -> 'Operation not allowed' = AWS ne naye account pe Bedrock rok rakha hai (Support se khulta hai)."
    echo "     -> Tab tak Gemini use karo: ./scripts/set-gemini-key.sh"
    problems=$((problems + 1))
  fi
fi

step "3/3 Mummy ki awaaz"
if [[ -n "${BS5_SARVAM_API_KEY:-}" ]]; then
  if curl -fsS -o /dev/null --max-time 15 https://api.sarvam.ai/text-to-speech \
      -H "api-subscription-key: $BS5_SARVAM_API_KEY" -H 'content-type: application/json' \
      -d "{\"text\":\"नमस्ते\",\"language_code\":\"hi-IN\",\"model\":\"bulbul:v4-flash\",\"speaker\":\"$SARVAM_SPEAKER\"}" \
      2>/tmp/bs5-sarvam-error; then
    ok "Sarvam chal raha hai (voice: $SARVAM_SPEAKER). Polly sirf backup hai."
  else
    fail "Sarvam key / voice kaam nahi kar rahi: $(head -c 200 /tmp/bs5-sarvam-error)"
    echo "     -> https://dashboard.sarvam.ai se key lo, phir: ./scripts/set-sarvam-key.sh"
    problems=$((problems + 1))
  fi
fi
echo "  Polly (backup):"
for voice in "Kiara generative hi-IN" "Kajal neural hi-IN"; do
  read -r voice_id engine language <<<"$voice"
  if aws_cli polly synthesize-speech --voice-id "$voice_id" --engine "$engine" --language-code "$language" \
      --output-format mp3 --text "नमस्ते बेटा" /tmp/bs5-polly-test.mp3 >/dev/null 2>/tmp/bs5-polly-error; then
    ok "$voice_id ($engine) ready"
  else
    fail "$voice_id ($engine): $(head -c 160 /tmp/bs5-polly-error)"
    problems=$((problems + 1))
  fi
done

echo
if [[ $problems -eq 0 ]]; then
  ok "sab ready hai. ab chalao: ./scripts/deploy.sh"
else
  fail "$problems cheez theek karni hai (upar dekho)"
  exit 1
fi
