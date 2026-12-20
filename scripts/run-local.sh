#!/usr/bin/env bash
# Runs the Node backend on this laptop.
#   run-local.sh        Gemini + Sarvam from .bs5-secrets, no AWS at all
#   run-local.sh --aws  also uses your AWS profile (Polly backup, Bedrock if enabled)
set -euo pipefail
source "$(dirname "$0")/config.sh"

cd "$BACKEND_DIR"
[[ -d node_modules ]] || npm install --silent
if [[ "${1:-}" == "--aws" ]]; then
  export BS5_AWS_PROFILE="$AWS_PROFILE_NAME" BS5_AWS_REGION="$AWS_REGION_NAME"
fi
exec node src/server.js
