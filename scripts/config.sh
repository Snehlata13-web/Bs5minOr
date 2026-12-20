# Shared settings for all scripts. Override any of these with environment variables.
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BACKEND_DIR="$ROOT_DIR/backend"
APP_DIR="$ROOT_DIR/app"

AWS_PROFILE_NAME="${BS5_AWS_PROFILE:-bs5}"
# New "projects" AWS accounts can only create resources in their home Region; India is assigned Sydney.
AWS_REGION_NAME="${BS5_AWS_REGION:-ap-southeast-2}"
STACK_NAME="${BS5_STACK_NAME:-bs5minuteor}"
MODEL_FILE="$ROOT_DIR/.bs5-model"
SECRETS_FILE="$ROOT_DIR/.bs5-secrets"

# Optional secrets (e.g. BS5_GEMINI_API_KEY) live in a git-ignored file so they never land in code or zips.
if [[ -f "$SECRETS_FILE" ]]; then
  set -a
  source "$SECRETS_FILE"
  set +a
fi
GEMINI_MODEL_ID="${BS5_GEMINI_MODEL_ID:-gemini-3.5-flash-lite}"
SARVAM_SPEAKER="${BS5_SARVAM_SPEAKER:-aparna_hi_customer}"
SARVAM_PAPA_SPEAKER="${BS5_SARVAM_PAPA_SPEAKER:-shubh_hi_customer}"

# Prompts for a key without echoing it and stores NAME=value in the secrets file (other keys are kept).
save_secret() {
  local name="$1" label="$2" key
  read -r -s -p "$label API key paste karo (screen pe nahi dikhegi): " key
  echo
  [[ -n "$key" ]] || { fail "key khaali hai"; exit 1; }
  touch "$SECRETS_FILE"
  grep -v "^$name=" "$SECRETS_FILE" > "$SECRETS_FILE.tmp" || true
  printf '%s=%s\n' "$name" "$key" >> "$SECRETS_FILE.tmp"
  mv "$SECRETS_FILE.tmp" "$SECRETS_FILE"
  chmod 600 "$SECRETS_FILE"
  ok "$label key saved ($SECRETS_FILE). Ab chalao: ./scripts/preflight.sh"
}

# Tried in order; the first one this account can call wins.
MODEL_CANDIDATES=(
  "au.anthropic.claude-haiku-4-5-20251001-v1:0"
  "global.anthropic.claude-haiku-4-5-20251001-v1:0"
  "apac.anthropic.claude-haiku-4-5-20251001-v1:0"
  "anthropic.claude-haiku-4-5-20251001-v1:0"
  "apac.amazon.nova-lite-v1:0"
  "amazon.nova-lite-v1:0"
)

NODE_BIN="$(ls -d "$HOME"/.nvm/versions/node/v22*/bin 2>/dev/null | tail -1)"
# SAM CLI (in .tools), esbuild (bundles the Lambda) and Node must all be on PATH for deploys.
export PATH="$ROOT_DIR/.tools/bin:$BACKEND_DIR/node_modules/.bin:/opt/homebrew/bin:${NODE_BIN:+$NODE_BIN:}$PATH"

aws_cli() { aws --profile "$AWS_PROFILE_NAME" --region "$AWS_REGION_NAME" "$@"; }


ok() { printf '  \033[32m✔\033[0m %s\n' "$*"; }
fail() { printf '  \033[31m✘\033[0m %s\n' "$*"; }
step() { printf '\n\033[1m%s\033[0m\n' "$*"; }
