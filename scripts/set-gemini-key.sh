#!/usr/bin/env bash
# Saves your Gemini API key locally (git-ignored, never zipped). Get one free at https://aistudio.google.com/apikey
set -euo pipefail
source "$(dirname "$0")/config.sh"
save_secret BS5_GEMINI_API_KEY "Gemini"
