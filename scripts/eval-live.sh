#!/usr/bin/env bash
# Runs the live eval (real Gemini, optional real voices) with keys from .bs5-secrets. Usage: eval-live.sh [--mornings N] [--voice sarvam]
set -euo pipefail
source "$(dirname "$0")/config.sh"

cd "$BACKEND_DIR"
[[ -d node_modules ]] || npm install --silent
exec node evals/live.js "$@"
