#!/usr/bin/env bash
# Generates synthetic red-team kid messages with Gemini (about 4 API calls). Usage: eval-redteam.sh [--per-category N]
set -euo pipefail
source "$(dirname "$0")/config.sh"

cd "$BACKEND_DIR"
[[ -d node_modules ]] || npm install --silent
exec node evals/redteam.js "$@"
