#!/usr/bin/env bash
# One command deploy: checks AWS, builds + deploys the backend with SAM, points the app at it, smoke-tests it.
set -euo pipefail
source "$(dirname "$0")/config.sh"

"$ROOT_DIR/scripts/preflight.sh"
MODEL_ID="${BS5_MODEL_ID:-$(cat "$MODEL_FILE" 2>/dev/null || echo "global.anthropic.claude-haiku-4-5-20251001-v1:0")}"
BRAIN_LABEL="${BS5_GEMINI_API_KEY:+gemini ($GEMINI_MODEL_ID)}"
MUMMY_VOICE="${BS5_MUMMY_VOICE:-Kiara/generative}"
PAPA_VOICE="${BS5_PAPA_VOICE:-Aditi/standard}"

step "SAM build (esbuild ek file bundle banata hai, Docker ki zaroorat nahi)"
command -v sam >/dev/null || { fail "SAM CLI nahi mila. Chalao: ./scripts/install-sam.sh"; exit 1; }
cd "$BACKEND_DIR"
[[ -d node_modules ]] || npm install --silent
sam build --template template.yaml

step "SAM deploy -> stack '$STACK_NAME' in $AWS_REGION_NAME (brain: ${BRAIN_LABEL:-bedrock $MODEL_ID})"
sam deploy \
  --stack-name "$STACK_NAME" \
  --profile "$AWS_PROFILE_NAME" \
  --region "$AWS_REGION_NAME" \
  --resolve-s3 \
  --capabilities CAPABILITY_IAM \
  --no-confirm-changeset \
  --no-fail-on-empty-changeset \
  --parameter-overrides "ModelId=$MODEL_ID" "MummyVoice=$MUMMY_VOICE" "PapaVoice=$PAPA_VOICE" \
    "GeminiApiKey=${BS5_GEMINI_API_KEY:-}" "GeminiModelId=$GEMINI_MODEL_ID" \
    "SarvamApiKey=${BS5_SARVAM_API_KEY:-}" "SarvamSpeaker=$SARVAM_SPEAKER" "SarvamPapaSpeaker=$SARVAM_PAPA_SPEAKER"

API_URL=$(aws_cli cloudformation describe-stacks --stack-name "$STACK_NAME" \
  --query "Stacks[0].Outputs[?OutputKey=='ApiUrl'].OutputValue" --output text)
ok "API URL: $API_URL"

step "App ko deployed API se jod rahe hain"
"$ROOT_DIR/scripts/use-api.sh" "$API_URL"

"$ROOT_DIR/scripts/smoke-test.sh" "$API_URL"

cat <<EOF

🎉 Backend live hai!
   Agla step (phone APK):  ./scripts/build-apk.sh
   Logs dekhne ke liye:    cd backend && sam logs --stack-name $STACK_NAME --profile $AWS_PROFILE_NAME --region $AWS_REGION_NAME --tail
EOF
