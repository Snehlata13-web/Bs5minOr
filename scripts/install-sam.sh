#!/usr/bin/env bash
# Installs the AWS SAM CLI (only needed for ./scripts/deploy.sh).
set -euo pipefail
source "$(dirname "$0")/config.sh"

if command -v sam >/dev/null; then
  ok "SAM CLI already installed: $(sam --version)"
  exit 0
fi
if command -v brew >/dev/null; then
  brew install aws-sam-cli
else
  PYTHON=$(command -v python3.13 || command -v python3.12 || command -v python3.11 || command -v python3 || true)
  [[ -n "$PYTHON" ]] || { fail "SAM CLI ke liye Homebrew ya Python 3.10+ chahiye"; exit 1; }
  "$PYTHON" -m venv "$ROOT_DIR/.tools"
  "$ROOT_DIR/.tools/bin/pip" install -q aws-sam-cli
fi
ok "SAM CLI: $(sam --version)"
